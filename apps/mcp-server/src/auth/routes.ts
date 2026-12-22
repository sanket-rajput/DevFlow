import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { OAuthStore } from '@devflow/shared';
import { z } from 'zod';
import { deriveTenantKey } from '../byok.js';
import type { McpServerConfig } from '../config.js';
import { InMemorySlidingWindowLimiter } from '../transports/rateLimiter.js';
import { fetchClientMetadataDocument, isAllowedRedirectUri } from './cimd.js';
import { renderConsentPage } from './consentPage.js';
import { generateOpaqueToken, hashToken, verifyPkceS256 } from './crypto.js';
import { issueAccessToken } from './jwt.js';
import type { JiraCredentialVault } from './vault.js';

export const SUPPORTED_SCOPES = ['jira:read', 'memory:write', 'offline_access'] as const;

interface PendingAuthRequest {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string;
  scope: string;
  resource: string;
  codeChallenge: string;
  expiresAt: number;
}

const RegisterRequestSchema = z.object({
  client_name: z.string().min(1).max(200).default('MCP Client'),
  redirect_uris: z.array(z.string().url()).min(1).max(20),
  application_type: z.enum(['web', 'native']).optional(),
  token_endpoint_auth_method: z.enum(['none', 'client_secret_post']).optional(),
});

function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  return typeof forwarded === 'string'
    ? (forwarded.split(',')[0]?.trim() ?? 'unknown')
    : (req.socket.remoteAddress ?? 'unknown');
}

export interface OAuthHandlerDeps {
  config: McpServerConfig;
  store: OAuthStore;
  vault: JiraCredentialVault;
  fetchFn?: typeof fetch;
}

function readBodyText(req: IncomingMessage, maxBytes = 64 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseFormOrJson(contentType: string, rawBody: string): Record<string, string> {
  if (contentType.includes('application/json')) {
    const parsed: unknown = JSON.parse(rawBody || '{}');
    const out: Record<string, string> = {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string') {
          out[k] = v;
        }
      }
    }
    return out;
  }
  const params = new URLSearchParams(rawBody);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: object,
  extraHeaders?: Record<string, string>,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
    ...(extraHeaders ?? {}),
  });
  res.end(payload);
}

function sendHtml(res: ServerResponse, status: number, html: string): void {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY',
    'Content-Length': Buffer.byteLength(html),
  });
  res.end(html);
}

function sendRedirect(res: ServerResponse, location: string): void {
  res.writeHead(302, {
    Location: location,
    'Cache-Control': 'no-store',
  });
  res.end();
}

function normalizeScope(rawScope: string | undefined): string {
  const requested = (rawScope ?? 'jira:read memory:write offline_access')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const allowed = new Set<string>(SUPPORTED_SCOPES);
  const filtered = [...new Set(requested.filter((s) => allowed.has(s)))];
  return filtered.length > 0 ? filtered.join(' ') : 'jira:read';
}

export function createOAuthRouter(deps: OAuthHandlerDeps) {
  const { config, store, vault } = deps;
  const fetchFn = deps.fetchFn ?? fetch;
  const registerLimiter = new InMemorySlidingWindowLimiter(config.oauthRegisterRateLimitPerMin);
  const authorizeLimiter = new InMemorySlidingWindowLimiter(config.oauthAuthorizeRateLimitPerMin);
  const tokenLimiter = new InMemorySlidingWindowLimiter(config.oauthTokenRateLimitPerMin);
  const pendingRequests = new Map<string, PendingAuthRequest>();

  const issuer = config.publicBaseUrl.replace(/\/+$/, '');
  const canonicalResource = `${issuer}/mcp`;
  const protectedResourceMetadataUrl = `${issuer}/.well-known/oauth-protected-resource/mcp`;

  async function resolveClientAndRedirect(
    clientId: string,
    redirectUri: string,
  ): Promise<{ ok: true; clientName: string } | { ok: false; error: string }> {
    if (clientId.startsWith('https://')) {
      try {
        const doc = await fetchClientMetadataDocument(clientId, fetchFn);
        if (!doc.redirect_uris.includes(redirectUri)) {
          return {
            ok: false,
            error: 'redirect_uri is not registered in client metadata document.',
          };
        }
        await store.upsertClient({
          client_id: doc.client_id,
          client_type: 'cimd',
          client_name: doc.client_name,
          redirect_uris: doc.redirect_uris,
          application_type: doc.application_type ?? 'web',
          metadata_json: doc as unknown as Record<string, unknown>,
        });
        return { ok: true, clientName: doc.client_name };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to validate CIMD client_id.',
        };
      }
    }

    const client = await store.getClient(clientId);
    if (!client) {
      return { ok: false, error: 'Unknown client_id.' };
    }
    if (!client.redirect_uris.includes(redirectUri)) {
      return { ok: false, error: 'redirect_uri does not match registered client.' };
    }
    return { ok: true, clientName: client.client_name };
  }

  async function issueAuthCodeAndRedirect(
    res: ServerResponse,
    pending: PendingAuthRequest,
    tenantKey: string,
  ): Promise<void> {
    const rawCode = generateOpaqueToken(32);
    const codeHash = hashToken(rawCode);
    const expiresAt = new Date(Date.now() + config.oauthCodeTtlSec * 1000).toISOString();

    await store.saveAuthCode({
      code_hash: codeHash,
      client_id: pending.clientId,
      tenant_key: tenantKey,
      redirect_uri: pending.redirectUri,
      scope: pending.scope,
      resource: pending.resource,
      code_challenge: pending.codeChallenge,
      code_challenge_method: 'S256',
      expires_at: expiresAt,
    });

    const target = new URL(pending.redirectUri);
    target.searchParams.set('code', rawCode);
    if (pending.state) {
      target.searchParams.set('state', pending.state);
    }
    // RFC 9207 issuer identification parameter
    target.searchParams.set('iss', issuer);
    sendRedirect(res, target.toString());
  }

  async function handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const method = req.method ?? 'GET';
    const path = url.pathname;

    // 1. RFC 9728 Protected Resource Metadata
    if (
      method === 'GET' &&
      (path === '/.well-known/oauth-protected-resource' ||
        path === '/.well-known/oauth-protected-resource/mcp')
    ) {
      sendJson(res, 200, {
        resource: canonicalResource,
        authorization_servers: [issuer],
        scopes_supported: [...SUPPORTED_SCOPES],
        bearer_methods_supported: ['header'],
      });
      return true;
    }

    // 2. RFC 8414 + MCP 2026-07-28 Authorization Server Metadata
    if (method === 'GET' && path === '/.well-known/oauth-authorization-server') {
      sendJson(res, 200, {
        issuer,
        authorization_endpoint: `${issuer}/oauth/authorize`,
        token_endpoint: `${issuer}/oauth/token`,
        registration_endpoint: `${issuer}/oauth/register`,
        revocation_endpoint: `${issuer}/oauth/revoke`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none', 'client_secret_post'],
        client_id_metadata_document_supported: true,
        authorization_response_iss_parameter_supported: true,
        scopes_supported: [...SUPPORTED_SCOPES],
      });
      return true;
    }

    // 3. Dynamic Client Registration (DCR)
    if (method === 'POST' && path === '/oauth/register') {
      const regRate = registerLimiter.allow(getClientIp(req));
      if (!regRate.allowed) {
        sendJson(
          res,
          429,
          {
            error: 'rate_limit_exceeded',
            error_description: 'Too many client registration requests.',
          },
          { 'Retry-After': String(regRate.retryAfterSec) },
        );
        return true;
      }

      const raw = await readBodyText(req);
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        sendJson(res, 400, {
          error: 'invalid_client_metadata',
          error_description: 'Invalid JSON.',
        });
        return true;
      }

      const parsed = RegisterRequestSchema.safeParse(body);
      if (!parsed.success) {
        sendJson(res, 400, {
          error: 'invalid_client_metadata',
          error_description: 'Invalid registration payload.',
        });
        return true;
      }

      for (const uri of parsed.data.redirect_uris) {
        if (!isAllowedRedirectUri(uri)) {
          sendJson(res, 400, {
            error: 'invalid_redirect_uri',
            error_description: `Redirect URI must use HTTPS or localhost loopback: ${uri}`,
          });
          return true;
        }
      }

      const clientId = randomUUID();
      await store.upsertClient({
        client_id: clientId,
        client_type: 'dcr',
        client_name: parsed.data.client_name,
        redirect_uris: parsed.data.redirect_uris,
        application_type: parsed.data.application_type ?? 'web',
        metadata_json: parsed.data as unknown as Record<string, unknown>,
      });

      sendJson(res, 201, {
        client_id: clientId,
        client_name: parsed.data.client_name,
        redirect_uris: parsed.data.redirect_uris,
        application_type: parsed.data.application_type ?? 'web',
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      });
      return true;
    }

    // 4. Authorization Endpoint (GET /oauth/authorize)
    if (method === 'GET' && path === '/oauth/authorize') {
      const authRate = authorizeLimiter.allow(getClientIp(req));
      if (!authRate.allowed) {
        sendJson(
          res,
          429,
          {
            error: 'rate_limit_exceeded',
            error_description: 'Too many authorization requests.',
          },
          { 'Retry-After': String(authRate.retryAfterSec) },
        );
        return true;
      }

      const clientId = url.searchParams.get('client_id') ?? '';
      const redirectUri = url.searchParams.get('redirect_uri') ?? '';
      const responseType = url.searchParams.get('response_type') ?? '';
      const codeChallenge = url.searchParams.get('code_challenge') ?? '';
      const codeChallengeMethod = url.searchParams.get('code_challenge_method') ?? '';
      const state = url.searchParams.get('state') ?? '';
      const resource = url.searchParams.get('resource') || canonicalResource;
      const scope = normalizeScope(url.searchParams.get('scope') ?? undefined);

      if (resource !== canonicalResource) {
        sendJson(res, 400, {
          error: 'invalid_target',
          error_description: `Requested resource must match canonical MCP endpoint ${canonicalResource}.`,
        });
        return true;
      }

      if (!clientId || !redirectUri) {
        sendJson(res, 400, {
          error: 'invalid_request',
          error_description: 'client_id and redirect_uri are required.',
        });
        return true;
      }

      const clientCheck = await resolveClientAndRedirect(clientId, redirectUri);
      if (!clientCheck.ok) {
        sendJson(res, 400, { error: 'invalid_client', error_description: clientCheck.error });
        return true;
      }

      if (responseType !== 'code') {
        sendJson(res, 400, {
          error: 'unsupported_response_type',
          error_description: 'Only response_type=code is supported.',
        });
        return true;
      }

      if (!codeChallenge || codeChallengeMethod !== 'S256') {
        sendJson(res, 400, {
          error: 'invalid_request',
          error_description: 'PKCE with code_challenge_method=S256 is mandatory.',
        });
        return true;
      }

      if (resource !== canonicalResource) {
        sendJson(res, 400, {
          error: 'invalid_target',
          error_description: `Invalid resource. Expected ${canonicalResource}.`,
        });
        return true;
      }

      const stateToken = generateOpaqueToken(24);
      pendingRequests.set(stateToken, {
        clientId,
        clientName: clientCheck.clientName,
        redirectUri,
        state,
        scope,
        resource,
        codeChallenge,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });

      const atlassianAuthUrl =
        config.atlassianClientId && config.atlassianClientSecret
          ? `https://auth.atlassian.com/authorize?${new URLSearchParams({
              audience: 'api.atlassian.com',
              client_id: config.atlassianClientId,
              scope: 'read:jira-work read:jira-user offline_access',
              redirect_uri: `${issuer}/oauth/atlassian/callback`,
              state: stateToken,
              response_type: 'code',
              prompt: 'consent',
            }).toString()}`
          : null;

      sendHtml(
        res,
        200,
        renderConsentPage({
          clientName: clientCheck.clientName,
          redirectHost: new URL(redirectUri).host,
          scopes: scope.split(' '),
          stateToken,
          atlassianAuthUrl,
          defaultJiraBaseUrl: config.jiraBaseUrl,
        }),
      );
      return true;
    }

    // 5. Self-serve BYOK Jira Consent Form Submission
    if (method === 'POST' && path === '/oauth/authorize/byok') {
      const contentType = String(req.headers['content-type'] ?? '');
      const form = parseFormOrJson(contentType, await readBodyText(req));
      const stateToken = form['auth_state'] ?? '';
      const jiraBaseUrl = (form['jira_base_url'] ?? '').trim().replace(/\/+$/, '');
      const jiraEmail = (form['jira_email'] ?? '').trim();
      const jiraApiToken = (form['jira_api_token'] ?? '').trim();

      const pending = pendingRequests.get(stateToken);
      if (!pending || pending.expiresAt <= Date.now()) {
        pendingRequests.delete(stateToken);
        sendJson(res, 400, {
          error: 'invalid_request',
          error_description: 'Authorization session expired. Please restart connector login.',
        });
        return true;
      }

      const renderError = (msg: string) =>
        sendHtml(
          res,
          400,
          renderConsentPage({
            clientName: pending.clientName,
            redirectHost: new URL(pending.redirectUri).host,
            scopes: pending.scope.split(' '),
            stateToken,
            atlassianAuthUrl: null,
            errorMessage: msg,
            defaultJiraBaseUrl: jiraBaseUrl,
          }),
        );

      if (!jiraBaseUrl.startsWith('https://') || !jiraEmail.includes('@') || !jiraApiToken) {
        renderError('Provide a valid HTTPS Jira URL, account email, and API token.');
        return true;
      }

      // Live verify against Jira Cloud /rest/api/3/myself before persisting encrypted
      const basicAuth = Buffer.from(`${jiraEmail}:${jiraApiToken}`, 'utf8').toString('base64');
      try {
        const verifyRes = await fetchFn(`${jiraBaseUrl}/rest/api/3/myself`, {
          headers: { Authorization: `Basic ${basicAuth}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        });
        if (!verifyRes.ok) {
          renderError(
            `Jira rejected those credentials (HTTP ${verifyRes.status}). Check URL, email, and API token.`,
          );
          return true;
        }
      } catch {
        renderError('Could not reach Jira Cloud to verify credentials. Check the site URL.');
        return true;
      }

      const tenantKey = deriveTenantKey(jiraBaseUrl);
      await vault.saveByokConnection({
        tenantKey,
        jiraBaseUrl,
        email: jiraEmail,
        apiToken: jiraApiToken,
        allowedProjects: config.defaultScope.allowed_projects,
      });

      pendingRequests.delete(stateToken);
      await issueAuthCodeAndRedirect(res, pending, tenantKey);
      return true;
    }

    // 6. Atlassian OAuth 2.0 (3LO) Callback
    if (method === 'GET' && path === '/oauth/atlassian/callback') {
      const code = url.searchParams.get('code') ?? '';
      const stateToken = url.searchParams.get('state') ?? '';
      const pending = pendingRequests.get(stateToken);
      if (
        !pending ||
        pending.expiresAt <= Date.now() ||
        !code ||
        !config.atlassianClientId ||
        !config.atlassianClientSecret
      ) {
        sendJson(res, 400, {
          error: 'invalid_request',
          error_description: 'Invalid or expired Atlassian OAuth callback state.',
        });
        return true;
      }

      const tokenRes = await fetchFn('https://auth.atlassian.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          client_id: config.atlassianClientId,
          client_secret: config.atlassianClientSecret,
          code,
          redirect_uri: `${issuer}/oauth/atlassian/callback`,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!tokenRes.ok) {
        sendJson(res, 502, {
          error: 'server_error',
          error_description: 'Failed to exchange Atlassian authorization code.',
        });
        return true;
      }
      const tokenData = (await tokenRes.json()) as {
        access_token: string;
        refresh_token?: string;
        expires_in?: number;
      };

      const resourcesRes = await fetchFn(
        'https://api.atlassian.com/oauth/token/accessible-resources',
        {
          headers: {
            Authorization: `Bearer ${tokenData.access_token}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!resourcesRes.ok) {
        sendJson(res, 502, {
          error: 'server_error',
          error_description: 'Failed to fetch Atlassian accessible resources.',
        });
        return true;
      }
      const resources = (await resourcesRes.json()) as Array<{ id: string; url: string }>;
      const firstSite = resources[0];
      if (!firstSite) {
        sendJson(res, 400, {
          error: 'access_denied',
          error_description: 'No accessible Jira Cloud sites found for this Atlassian account.',
        });
        return true;
      }

      const tenantKey = deriveTenantKey(firstSite.url);
      await vault.saveAtlassian3loConnection({
        tenantKey,
        jiraBaseUrl: firstSite.url,
        jiraCloudId: firstSite.id,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token ?? null,
        expiresInSeconds: tokenData.expires_in ?? 3600,
        allowedProjects: config.defaultScope.allowed_projects,
      });

      pendingRequests.delete(stateToken);
      await issueAuthCodeAndRedirect(res, pending, tenantKey);
      return true;
    }

    // 7. Token Endpoint (authorization_code + refresh_token rotation)
    if (method === 'POST' && path === '/oauth/token') {
      const tokRate = tokenLimiter.allow(getClientIp(req));
      if (!tokRate.allowed) {
        sendJson(
          res,
          429,
          {
            error: 'rate_limit_exceeded',
            error_description: 'Too many token requests.',
          },
          { 'Retry-After': String(tokRate.retryAfterSec) },
        );
        return true;
      }

      const contentType = String(req.headers['content-type'] ?? '');
      const form = parseFormOrJson(contentType, await readBodyText(req));
      const grantType = form['grant_type'] ?? '';

      if (grantType === 'authorization_code') {
        const rawCode = form['code'] ?? '';
        const clientId = form['client_id'] ?? '';
        const redirectUri = form['redirect_uri'] ?? '';
        const codeVerifier = form['code_verifier'] ?? '';
        const resource = form['resource'] || canonicalResource;

        if (!rawCode || !clientId || !redirectUri || !codeVerifier) {
          sendJson(res, 400, {
            error: 'invalid_request',
            error_description: 'Missing required authorization_code parameters.',
          });
          return true;
        }

        const authCode = await store.consumeAuthCode(hashToken(rawCode));
        if (!authCode) {
          sendJson(res, 400, {
            error: 'invalid_grant',
            error_description: 'Authorization code is invalid, expired, or already used.',
          });
          return true;
        }

        if (
          authCode.client_id !== clientId ||
          authCode.redirect_uri !== redirectUri ||
          authCode.resource !== resource
        ) {
          sendJson(res, 400, {
            error: 'invalid_grant',
            error_description: 'client_id, redirect_uri, or resource mismatch.',
          });
          return true;
        }

        if (!verifyPkceS256(codeVerifier, authCode.code_challenge)) {
          sendJson(res, 400, {
            error: 'invalid_grant',
            error_description: 'PKCE S256 verification failed.',
          });
          return true;
        }

        const { token: accessToken, expiresIn } = issueAccessToken({
          secret: config.oauthJwtSecret,
          issuer,
          audience: authCode.resource,
          tenantKey: authCode.tenant_key,
          clientId: authCode.client_id,
          scope: authCode.scope,
          ttlSeconds: config.oauthAccessTokenTtlSec,
        });

        const responseBody: Record<string, unknown> = {
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: expiresIn,
          scope: authCode.scope,
        };

        if (authCode.scope.split(' ').includes('offline_access')) {
          const rawRefresh = generateOpaqueToken(32);
          await store.saveRefreshToken({
            token_hash: hashToken(rawRefresh),
            client_id: authCode.client_id,
            tenant_key: authCode.tenant_key,
            scope: authCode.scope,
            resource: authCode.resource,
            expires_at: new Date(Date.now() + config.oauthRefreshTokenTtlSec * 1000).toISOString(),
            rotated_from_hash: null,
          });
          responseBody['refresh_token'] = rawRefresh;
        }

        sendJson(res, 200, responseBody);
        return true;
      }

      if (grantType === 'refresh_token') {
        const rawRefresh = form['refresh_token'] ?? '';
        if (!rawRefresh) {
          sendJson(res, 400, {
            error: 'invalid_request',
            error_description: 'refresh_token is required.',
          });
          return true;
        }

        const oldHash = hashToken(rawRefresh);
        const existing = await store.getRefreshToken(oldHash);
        if (
          !existing ||
          existing.revoked_at !== null ||
          Date.parse(existing.expires_at) <= Date.now()
        ) {
          sendJson(res, 400, {
            error: 'invalid_grant',
            error_description: 'Refresh token is invalid, expired, or revoked.',
          });
          return true;
        }

        // Rotate refresh token on every use
        await store.revokeRefreshToken(oldHash);
        const newRefresh = generateOpaqueToken(32);
        await store.saveRefreshToken({
          token_hash: hashToken(newRefresh),
          client_id: existing.client_id,
          tenant_key: existing.tenant_key,
          scope: existing.scope,
          resource: existing.resource,
          expires_at: new Date(Date.now() + config.oauthRefreshTokenTtlSec * 1000).toISOString(),
          rotated_from_hash: oldHash,
        });

        const { token: accessToken, expiresIn } = issueAccessToken({
          secret: config.oauthJwtSecret,
          issuer,
          audience: existing.resource,
          tenantKey: existing.tenant_key,
          clientId: existing.client_id,
          scope: existing.scope,
          ttlSeconds: config.oauthAccessTokenTtlSec,
        });

        sendJson(res, 200, {
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: expiresIn,
          refresh_token: newRefresh,
          scope: existing.scope,
        });
        return true;
      }

      sendJson(res, 400, {
        error: 'unsupported_grant_type',
        error_description: 'Supported grant types: authorization_code, refresh_token.',
      });
      return true;
    }

    // 8. Token Revocation (RFC 7009)
    if (method === 'POST' && path === '/oauth/revoke') {
      const contentType = String(req.headers['content-type'] ?? '');
      const form = parseFormOrJson(contentType, await readBodyText(req));
      const token = form['token'] ?? '';
      if (token) {
        await store.revokeRefreshToken(hashToken(token));
      }
      sendJson(res, 200, { revoked: true });
      return true;
    }

    return false;
  }

  return { handle, issuer, canonicalResource, protectedResourceMetadataUrl };
}
