import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { DEV_142_READY, InMemoryOAuthStore, InMemoryRepository } from '@devflow/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  JiraCredentialVault,
  assertSafeExternalHttpsUrl,
  computePkceS256Challenge,
  decryptSecret,
  encryptSecret,
  issueAccessToken,
  parseEncryptionKey,
  verifyAccessToken,
} from '../auth/index.js';
import { loadMcpConfig } from '../config.js';
import { LocalHashQueryEmbedder } from '../tools/handlers.js';
import { createMcpHttpServer } from '../transports/http.js';

const TEST_ISSUER = 'https://devflow.project7.me';
const TEST_RESOURCE = `${TEST_ISSUER}/mcp`;
const TEST_JWT_SECRET = randomBytes(32).toString('hex');
const TEST_ENC_KEY_HEX = randomBytes(32).toString('hex');
const TEST_LEGACY_BEARER = 'legacy-bearer-token-12345';

function parseMcpSseOrJson(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  for (const line of trimmed.split(/\r?\n/)) {
    if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (payload.startsWith('{')) {
        return JSON.parse(payload) as Record<string, unknown>;
      }
    }
  }
  return { raw: trimmed };
}

async function startTestServer(overrides: { oauthScope?: string } = {}) {
  const repo = new InMemoryRepository();
  await repo.upsertProject({ project_key: 'DEV', name: 'DevFlow' });
  await repo.upsertIssue(DEV_142_READY);

  const oauthStore = new InMemoryOAuthStore();
  const encKey = parseEncryptionKey(TEST_ENC_KEY_HEX);
  const vault = new JiraCredentialVault(oauthStore, encKey);

  const config = loadMcpConfig({
    NODE_ENV: 'test',
    USE_IN_MEMORY_DB: 'true',
    OAUTH_ENABLED: 'true',
    BYOK_STRICT_MODE: 'true',
    PUBLIC_BASE_URL: TEST_ISSUER,
    OAUTH_JWT_SECRET: TEST_JWT_SECRET,
    CREDENTIAL_ENCRYPTION_KEY: TEST_ENC_KEY_HEX,
    MCP_BEARER_TOKEN: TEST_LEGACY_BEARER,
    ALLOWED_PROJECTS: 'DEV',
    ALLOWED_GROUPS: 'backend',
  });

  const mockJiraFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/rest/api/3/myself')) {
      return new Response(JSON.stringify({ accountId: 'acc-123', displayName: 'Alice' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('Not Found', { status: 404 });
  });

  const server = createMcpHttpServer({
    config,
    repo,
    embedder: new LocalHashQueryEmbedder(384),
    oauthStore,
    vault,
    fetchFn: mockJiraFetch,
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    server,
    baseUrl,
    oauthStore,
    vault,
    mockJiraFetch,
    defaultScope: overrides.oauthScope ?? 'jira:read memory:write offline_access',
  };
}

describe('Phase 5: OAuth 2.1 Crypto, JWT & SSRF protections', () => {
  it('encrypts and decrypts secrets with AES-256-GCM and never stores plaintext', () => {
    const key = parseEncryptionKey(TEST_ENC_KEY_HEX);
    const plaintext = JSON.stringify({
      type: 'byok_vault',
      email: 'a@b.co',
      api_token: 'SECRET_99',
    });
    const blob = encryptSecret(plaintext, key);

    expect(blob.ciphertext.toString('utf8')).not.toContain('SECRET_99');
    expect(decryptSecret(blob.ciphertext, blob.iv, blob.tag, key)).toBe(plaintext);

    // Tampered tag must fail authentication
    const badTag = Buffer.from(blob.tag);
    badTag[0] = (badTag[0] ?? 0) ^ 0xff;
    expect(() => decryptSecret(blob.ciphertext, blob.iv, badTag, key)).toThrow();
  });

  it('rejects wrong audience, wrong issuer, and expired JWT access tokens', () => {
    const now = 1_700_000_000;
    const { token } = issueAccessToken({
      secret: TEST_JWT_SECRET,
      issuer: TEST_ISSUER,
      audience: TEST_RESOURCE,
      tenantKey: 'tenant:abcdef0123456789',
      clientId: 'client-1',
      scope: 'jira:read',
      ttlSeconds: 300,
      nowSeconds: now,
    });

    // Valid
    const ok = verifyAccessToken({
      token,
      secret: TEST_JWT_SECRET,
      expectedIssuer: TEST_ISSUER,
      expectedAudience: TEST_RESOURCE,
      nowSeconds: now + 10,
    });
    expect(ok.ok).toBe(true);
    expect(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')).not.toContain('@');

    // Wrong audience
    expect(
      verifyAccessToken({
        token,
        secret: TEST_JWT_SECRET,
        expectedIssuer: TEST_ISSUER,
        expectedAudience: 'https://other.example/mcp',
        nowSeconds: now + 10,
      }).ok,
    ).toBe(false);

    // Wrong issuer
    expect(
      verifyAccessToken({
        token,
        secret: TEST_JWT_SECRET,
        expectedIssuer: 'https://evil.example',
        expectedAudience: TEST_RESOURCE,
        nowSeconds: now + 10,
      }).ok,
    ).toBe(false);

    // Expired
    expect(
      verifyAccessToken({
        token,
        secret: TEST_JWT_SECRET,
        expectedIssuer: TEST_ISSUER,
        expectedAudience: TEST_RESOURCE,
        nowSeconds: now + 301,
      }).ok,
    ).toBe(false);
  });

  it('blocks SSRF targets in CIMD client_id URL validation', async () => {
    await expect(assertSafeExternalHttpsUrl('http://127.0.0.1/meta.json')).rejects.toThrow('HTTPS');
    await expect(assertSafeExternalHttpsUrl('https://127.0.0.1/meta.json')).rejects.toThrow(
      'blocked',
    );
    await expect(assertSafeExternalHttpsUrl('https://169.254.169.254/latest')).rejects.toThrow(
      'blocked',
    );
    await expect(assertSafeExternalHttpsUrl('https://10.0.0.1/meta.json')).rejects.toThrow(
      'blocked',
    );
    await expect(assertSafeExternalHttpsUrl('https://192.168.1.5/meta.json')).rejects.toThrow(
      'blocked',
    );
    await expect(assertSafeExternalHttpsUrl('https://localhost/meta.json')).rejects.toThrow(
      'blocked',
    );
  });
});

describe('Phase 5: End-to-End OAuth 2.1 Connector & Dual-Mode MCP', () => {
  const serversToClose: Array<{ close: (cb: () => void) => void }> = [];

  afterEach(async () => {
    while (serversToClose.length > 0) {
      const s = serversToClose.pop();
      if (s) {
        await new Promise<void>((resolve) => s.close(() => resolve()));
      }
    }
  });

  it('serves RFC 9728 & RFC 8414 metadata and 401 WWW-Authenticate challenge', async () => {
    const ctx = await startTestServer();
    serversToClose.push(ctx.server);

    const prmRes = await fetch(`${ctx.baseUrl}/.well-known/oauth-protected-resource/mcp`);
    expect(prmRes.status).toBe(200);
    const prm = (await prmRes.json()) as Record<string, unknown>;
    expect(prm['resource']).toBe(TEST_RESOURCE);
    expect(prm['authorization_servers']).toEqual([TEST_ISSUER]);

    const asRes = await fetch(`${ctx.baseUrl}/.well-known/oauth-authorization-server`);
    expect(asRes.status).toBe(200);
    const asMeta = (await asRes.json()) as Record<string, unknown>;
    expect(asMeta['issuer']).toBe(TEST_ISSUER);
    expect(asMeta['code_challenge_methods_supported']).toEqual(['S256']);
    expect(asMeta['client_id_metadata_document_supported']).toBe(true);
    expect(asMeta['authorization_response_iss_parameter_supported']).toBe(true);

    const unauth = await fetch(`${ctx.baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(unauth.status).toBe(401);
    const wwwAuth = unauth.headers.get('www-authenticate') ?? '';
    expect(wwwAuth).toContain(
      `resource_metadata="${TEST_ISSUER}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it('completes DCR -> PKCE S256 authorize -> RFC 9207 iss -> single-use code -> refresh rotation -> MCP tools', async () => {
    const ctx = await startTestServer();
    serversToClose.push(ctx.server);

    // 1. DCR registration (rejects plain http non-loopback redirect)
    const badDcr = await fetch(`${ctx.baseUrl}/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Bad Client',
        redirect_uris: ['http://evil.example/cb'],
      }),
    });
    expect(badDcr.status).toBe(400);

    const redirectUri = 'https://claude.ai/api/mcp/auth_callback';
    const dcrRes = await fetch(`${ctx.baseUrl}/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude Connector',
        redirect_uris: [redirectUri],
      }),
    });
    expect(dcrRes.status).toBe(201);
    const dcr = (await dcrRes.json()) as { client_id: string };

    // 2. GET /oauth/authorize renders dark consent screen with auth_state
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = computePkceS256Challenge(codeVerifier);
    const authUrl = new URL(`${ctx.baseUrl}/oauth/authorize`);
    authUrl.searchParams.set('client_id', dcr.client_id);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('state', 'xyz-state-123');
    authUrl.searchParams.set('scope', 'jira:read offline_access');
    authUrl.searchParams.set('resource', TEST_RESOURCE);

    const consentRes = await fetch(authUrl);
    expect(consentRes.status).toBe(200);
    const html = await consentRes.text();
    expect(html).toContain('claude.ai');
    const stateMatch = /name="auth_state" value="([^"]+)"/.exec(html);
    const authState = stateMatch?.[1];
    expect(authState).toBeTruthy();

    // 3. Submit BYOK form -> encrypts secret in vault & redirects with RFC 9207 iss
    const form = new URLSearchParams({
      auth_state: authState ?? '',
      jira_base_url: 'https://acme.atlassian.net',
      jira_email: 'alice@acme.example',
      jira_api_token: 'LIVE_RAW_TOKEN_SHOULD_BE_ENCRYPTED',
    });
    const approveRes = await fetch(`${ctx.baseUrl}/oauth/authorize/byok`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      redirect: 'manual',
    });
    expect(approveRes.status).toBe(302);
    const loc = new URL(approveRes.headers.get('location') ?? '');
    expect(`${loc.origin}${loc.pathname}`).toBe(redirectUri);
    expect(loc.searchParams.get('state')).toBe('xyz-state-123');
    expect(loc.searchParams.get('iss')).toBe(TEST_ISSUER);
    const code = loc.searchParams.get('code') ?? '';
    expect(code.length).toBeGreaterThan(20);

    // 4. Token exchange with PKCE S256
    const tokenRes = await fetch(`${ctx.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: dcr.client_id,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
        resource: TEST_RESOURCE,
      }).toString(),
    });
    expect(tokenRes.status).toBe(200);
    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };
    expect(tokens.access_token).not.toContain('LIVE_RAW_TOKEN');
    expect(tokens.refresh_token).toBeTruthy();

    // 5. Replaying single-use auth code must fail
    const replayRes = await fetch(`${ctx.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: dcr.client_id,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
        resource: TEST_RESOURCE,
      }).toString(),
    });
    expect(replayRes.status).toBe(400);

    // 6. Calling POST /mcp with ONLY the OAuth JWT (zero X-Jira-* headers) succeeds
    const mcpRes = await fetch(`${ctx.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'reveal_seed', arguments: { issue_key: 'DEV-142' } },
      }),
    });
    expect(mcpRes.status).toBe(200);
    const mcpBody = parseMcpSseOrJson(await mcpRes.text());
    expect(JSON.stringify(mcpBody)).toContain('DEV-142');

    // 7. Calling write tool with jira:read-only scope returns 403 insufficient_scope
    const forbidden = await fetch(`${ctx.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: {
          name: 'record_agent_memory',
          arguments: {
            issue_key: 'DEV-142',
            project_key: 'DEV',
            kind: 'DECISION',
            summary: 'Should be blocked by scope',
          },
        },
      }),
    });
    expect(forbidden.status).toBe(403);
    expect(forbidden.headers.get('www-authenticate')).toContain('error="insufficient_scope"');

    // 8. Refresh token rotation invalidates old refresh token
    const rotateRes = await fetch(`${ctx.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      }).toString(),
    });
    expect(rotateRes.status).toBe(200);
    const rotated = (await rotateRes.json()) as { refresh_token: string };
    expect(rotated.refresh_token).not.toBe(tokens.refresh_token);

    const oldRefreshReplay = await fetch(`${ctx.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      }).toString(),
    });
    expect(oldRefreshReplay.status).toBe(400);
  });

  it('preserves legacy MCP_BEARER_TOKEN + X-Jira-* BYOK header compatibility', async () => {
    const ctx = await startTestServer();
    serversToClose.push(ctx.server);

    const legacyNoByok = await fetch(`${ctx.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TEST_LEGACY_BEARER}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(legacyNoByok.status).toBe(401);
    const errJson = (await legacyNoByok.json()) as { error: string };
    expect(errJson.error).toBe('BYOK_CREDENTIALS_REQUIRED');

    const legacyWithByok = await fetch(`${ctx.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TEST_LEGACY_BEARER}`,
        'X-Jira-Base-Url': 'https://acme.atlassian.net',
        'X-Jira-Email': 'alice@acme.example',
        'X-Jira-Api-Token': 'tok',
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'connect_jira_check', arguments: {} },
      }),
    });
    expect(legacyWithByok.status).toBe(200);
    const body = parseMcpSseOrJson(await legacyWithByok.text());
    expect(JSON.stringify(body)).toContain('tenant:');
  });
});
