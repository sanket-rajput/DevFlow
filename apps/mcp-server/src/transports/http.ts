import { randomUUID, timingSafeEqual } from 'node:crypto';
import { type IncomingMessage, createServer } from 'node:http';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import {
  type AclScope,
  type DevFlowRepository,
  type FrontierSummary,
  type OAuthStore,
  type ReadinessReport,
  createLogger,
} from '@devflow/shared';
import { type JiraCredentialVault, createOAuthRouter, verifyAccessToken } from '../auth/index.js';
import { type ByokResolution, resolveByokCredentials } from '../byok.js';
import { BoundedTtlCache } from '../cache.js';
import type { McpServerConfig } from '../config.js';
import { MCP_SERVER_NAME, MCP_SERVER_VERSION, createDevFlowMcpServer } from '../server.js';
import { EXPENSIVE_TOOLS, type QueryEmbedder, requiredScopeForTool } from '../tools/handlers.js';
import { ConcurrencySemaphore, InMemorySlidingWindowLimiter } from './rateLimiter.js';

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function resolveLegacyBearerScope(
  bearer: string,
  config: McpServerConfig,
): { tokenId: string; scope: AclScope } | null {
  for (const [token, scope] of config.tokenScopes.entries()) {
    if (safeEquals(bearer, token)) {
      return { tokenId: token.slice(0, 8), scope };
    }
  }
  if (config.bearerToken && safeEquals(bearer, config.bearerToken)) {
    return { tokenId: 'default-bearer', scope: config.defaultScope };
  }
  return null;
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 1024 * 1024) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export interface CreateMcpHttpServerParams {
  config: McpServerConfig;
  repo: DevFlowRepository;
  embedder: QueryEmbedder;
  oauthStore?: OAuthStore;
  vault?: JiraCredentialVault;
  fetchFn?: typeof fetch;
}

export function createMcpHttpServer(params: CreateMcpHttpServerParams) {
  const { config, repo, embedder, oauthStore, vault, fetchFn } = params;
  const baselineLimiter = new InMemorySlidingWindowLimiter(config.rateLimitPerMin);
  const sseLimiter = new InMemorySlidingWindowLimiter(config.sseRateLimitPerMin);
  const sseSemaphore = new ConcurrencySemaphore(config.sseMaxConcurrentPerTenant);
  const expensiveToolLimiter = new InMemorySlidingWindowLimiter(
    config.expensiveToolRateLimitPerMin,
  );
  const expensiveToolSemaphore = new ConcurrencySemaphore(config.expensiveToolMaxConcurrency);
  const readinessCache = new BoundedTtlCache<ReadinessReport>(config.readCacheTtlMs);
  const frontierCache = new BoundedTtlCache<FrontierSummary>(config.readCacheTtlMs);
  const logger = createLogger({ service: MCP_SERVER_NAME, level: config.logLevel });

  const issuer = config.publicBaseUrl.replace(/\/+$/, '');
  const canonicalResource = `${issuer}/mcp`;
  const resourceMetadataUrl = `${issuer}/.well-known/oauth-protected-resource/mcp`;

  const oauthRouter =
    config.oauthEnabled && oauthStore && vault
      ? createOAuthRouter({ config, store: oauthStore, vault, fetchFn })
      : null;

  return createServer(async (req, res) => {
    const startedAt = Date.now();
    const requestId =
      typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
        ? req.headers['x-request-id'].trim()
        : randomUUID();
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (oauthRouter) {
      try {
        const handled = await oauthRouter.handle(req, res, url);
        if (handled) {
          logger.info('oauth_request', {
            request_id: requestId,
            transport: 'http',
            method,
            path: url.pathname,
            status: res.statusCode,
            latency_ms: Date.now() - startedAt,
          });
          return;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'OAuth error';
        const body = JSON.stringify({ error: 'server_error', error_description: message });
        res.writeHead(500, {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'X-Request-Id': requestId,
        });
        res.end(body);
        logger.error('oauth_request_error', {
          request_id: requestId,
          path: url.pathname,
          status: 500,
          error: message,
        });
        return;
      }
    }

    if (method === 'GET' && (url.pathname === '/health' || url.pathname === '/mcp/health')) {
      const body = JSON.stringify({
        status: 'ok',
        service: MCP_SERVER_NAME,
        version: MCP_SERVER_VERSION,
        transport: 'http',
        oauth_enabled: Boolean(oauthRouter),
        byok_strict_mode: config.byokStrictMode,
        db_mode: config.useInMemoryDb ? 'in_memory' : 'postgres',
      });
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'X-Request-Id': requestId,
      });
      res.end(body);
      logger.info('http_request', {
        request_id: requestId,
        transport: 'http',
        path: url.pathname,
        status: 200,
        latency_ms: Date.now() - startedAt,
      });
      return;
    }

    if (url.pathname !== '/mcp') {
      const body = JSON.stringify({ error: 'Not found' });
      res.writeHead(404, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'X-Request-Id': requestId,
      });
      res.end(body);
      return;
    }

    const authHeader =
      typeof req.headers['authorization'] === 'string' ? req.headers['authorization'] : undefined;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    const challengeHeader = oauthRouter
      ? `Bearer resource_metadata="${resourceMetadataUrl}", scope="jira:read memory:write"`
      : 'Bearer';

    // Dual-mode auth:
    // 1) Try OAuth 2.1 JWT first (ChatGPT / Claude remote connector mode)
    // 2) Fall back to legacy MCP_BEARER_TOKEN + X-Jira-* BYOK headers (Cursor / VS Code / CLI)
    let authMode: 'oauth' | 'legacy' | null = null;
    let tokenId = 'anonymous';
    let effectiveScope: AclScope = config.defaultScope;
    let grantedScopes: Set<string> | undefined;
    let byok: ByokResolution | undefined;
    let tenantKey: string | null = null;

    if (bearer && oauthRouter && vault) {
      const jwtCheck = verifyAccessToken({
        token: bearer,
        secret: config.oauthJwtSecret,
        expectedIssuer: issuer,
        expectedAudience: canonicalResource,
      });
      if (jwtCheck.ok) {
        const storedCreds = await vault.loadCredentials(jwtCheck.claims.tenant_key);
        if (!storedCreds) {
          const body = JSON.stringify({
            error: 'invalid_token',
            error_description: 'Jira connection not found for this token. Please reconnect.',
          });
          res.writeHead(401, {
            'Content-Type': 'application/json',
            'WWW-Authenticate': challengeHeader,
            'Content-Length': Buffer.byteLength(body),
            'X-Request-Id': requestId,
          });
          res.end(body);
          return;
        }

        authMode = 'oauth';
        tenantKey = jwtCheck.claims.tenant_key;
        tokenId = `${jwtCheck.claims.client_id}:${tenantKey}`;
        grantedScopes = new Set(jwtCheck.claims.scope.split(/\s+/).filter(Boolean));
        effectiveScope = {
          allowed_projects:
            storedCreds.allowedProjects.length > 0
              ? storedCreds.allowedProjects
              : [...config.defaultScope.allowed_projects],
          allowed_groups: config.byokStrictMode
            ? [...new Set([...config.defaultScope.allowed_groups, tenantKey])]
            : [...config.defaultScope.allowed_groups],
        };
        byok = {
          ok: true,
          credentials: {
            baseUrl: storedCreds.jiraBaseUrl,
            email: storedCreds.email ?? 'oauth-3lo',
            apiToken: storedCreds.apiToken ?? storedCreds.accessToken ?? '',
            source: 'env',
          },
          tenantKey,
        };
      }
    }

    if (!authMode) {
      if (!config.allowLegacyBearer) {
        const body = JSON.stringify({
          error: 'unauthorized',
          error_description:
            'Legacy MCP_BEARER_TOKEN auth is disabled (ALLOW_LEGACY_BEARER=false). Authenticate via OAuth 2.1.',
        });
        res.writeHead(401, {
          'Content-Type': 'application/json',
          'WWW-Authenticate': challengeHeader,
          'Content-Length': Buffer.byteLength(body),
          'X-Request-Id': requestId,
        });
        res.end(body);
        logger.warn('mcp_legacy_bearer_disabled', {
          request_id: requestId,
          transport: 'http',
          path: url.pathname,
          status: 401,
          latency_ms: Date.now() - startedAt,
        });
        return;
      }

      const requiresLegacyAuth = Boolean(
        oauthRouter || config.bearerToken || config.tokenScopes.size > 0,
      );
      if (requiresLegacyAuth) {
        const legacyCaller = bearer ? resolveLegacyBearerScope(bearer, config) : null;
        if (!legacyCaller) {
          const body = JSON.stringify({
            error: 'unauthorized',
            error_description: oauthRouter
              ? 'Authenticate via OAuth 2.1 connector flow or provide a valid MCP_BEARER_TOKEN.'
              : 'Unauthorized: invalid or missing Bearer token.',
          });
          res.writeHead(401, {
            'Content-Type': 'application/json',
            'WWW-Authenticate': challengeHeader,
            'Content-Length': Buffer.byteLength(body),
            'X-Request-Id': requestId,
          });
          res.end(body);
          logger.warn('mcp_auth_denied', {
            request_id: requestId,
            transport: 'http',
            path: url.pathname,
            status: 401,
            latency_ms: Date.now() - startedAt,
          });
          return;
        }
        tokenId = legacyCaller.tokenId;
        effectiveScope = legacyCaller.scope;
      }

      authMode = 'legacy';
      grantedScopes = new Set(config.legacyBearerAllowedScopes);
      byok = resolveByokCredentials({ headers: req.headers, config });
      if (config.byokStrictMode && !byok.ok) {
        const body = JSON.stringify({
          error: 'BYOK_CREDENTIALS_REQUIRED',
          missing: byok.missing,
          guidance: byok.guidance,
        });
        res.writeHead(401, {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'X-Request-Id': requestId,
        });
        res.end(body);
        logger.warn('mcp_byok_missing', {
          request_id: requestId,
          transport: 'http',
          path: url.pathname,
          status: 401,
          missing: byok.missing,
          latency_ms: Date.now() - startedAt,
        });
        return;
      }

      if (byok.ok) {
        tenantKey = byok.tenantKey;
        if (config.byokStrictMode) {
          effectiveScope = {
            allowed_projects: [...effectiveScope.allowed_projects],
            allowed_groups: [...new Set([...effectiveScope.allowed_groups, byok.tenantKey])],
          };
        }
      }
    }

    const rateKey = tenantKey ? `${tokenId}:${tenantKey}` : tokenId;
    const rate = baselineLimiter.allow(rateKey);
    res.setHeader('X-RateLimit-Limit', String(rate.limit));
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    res.setHeader('X-RateLimit-Reset', String(rate.resetSec));
    if (!rate.allowed) {
      const body = JSON.stringify({ error: 'Rate limit exceeded.', bucket: 'baseline' });
      res.writeHead(429, {
        'Content-Type': 'application/json',
        'Retry-After': String(rate.retryAfterSec),
        'X-RateLimit-Limit': String(rate.limit),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(rate.resetSec),
        'Content-Length': Buffer.byteLength(body),
        'X-Request-Id': requestId,
      });
      res.end(body);
      return;
    }

    // Separate bucket + concurrency cap for SSE/GET stream connections
    let releaseSse: (() => void) | null = null;
    if (method === 'GET') {
      const sseRate = sseLimiter.allow(rateKey);
      if (!sseRate.allowed) {
        const body = JSON.stringify({ error: 'SSE stream rate limit exceeded.', bucket: 'sse' });
        res.writeHead(429, {
          'Content-Type': 'application/json',
          'Retry-After': String(sseRate.retryAfterSec),
          'X-RateLimit-Limit': String(sseRate.limit),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(sseRate.resetSec),
          'Content-Length': Buffer.byteLength(body),
          'X-Request-Id': requestId,
        });
        res.end(body);
        return;
      }
      releaseSse = sseSemaphore.tryAcquire(rateKey);
      if (!releaseSse) {
        const body = JSON.stringify({
          error: 'Too many concurrent SSE streams for this tenant.',
          bucket: 'sse_concurrency',
        });
        res.writeHead(429, {
          'Content-Type': 'application/json',
          'Retry-After': '5',
          'Content-Length': Buffer.byteLength(body),
          'X-Request-Id': requestId,
        });
        res.end(body);
        return;
      }
      res.once('close', releaseSse);
      res.once('finish', releaseSse);
    }

    // Parse JSON-RPC body on POST so OAuth scope step-up & expensive-tool limits apply cleanly
    let parsedBody: unknown;
    let releaseExpensive: (() => void) | null = null;
    if (method === 'POST') {
      try {
        parsedBody = await readJsonBody(req);
      } catch {
        const body = JSON.stringify({ error: 'Invalid JSON request body.' });
        res.writeHead(400, {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'X-Request-Id': requestId,
        });
        res.end(body);
        return;
      }

      if (
        parsedBody &&
        typeof parsedBody === 'object' &&
        (parsedBody as { method?: unknown }).method === 'tools/call'
      ) {
        const toolName = (parsedBody as { params?: { name?: unknown } }).params?.name;
        const needed = typeof toolName === 'string' ? requiredScopeForTool(toolName) : null;
        if (grantedScopes && needed && !grantedScopes.has(needed)) {
          const body = JSON.stringify({
            error: 'insufficient_scope',
            error_description: `Tool "${String(toolName)}" requires scope "${needed}".`,
            required_scope: needed,
          });
          res.writeHead(403, {
            'Content-Type': 'application/json',
            'WWW-Authenticate': `Bearer error="insufficient_scope", scope="${needed}", resource_metadata="${resourceMetadataUrl}"`,
            'Content-Length': Buffer.byteLength(body),
            'X-Request-Id': requestId,
          });
          res.end(body);
          logger.warn('mcp_insufficient_scope', {
            request_id: requestId,
            transport: 'http',
            tool: String(toolName),
            required_scope: needed,
            status: 403,
          });
          return;
        }

        if (typeof toolName === 'string' && EXPENSIVE_TOOLS.has(toolName)) {
          const toolRate = expensiveToolLimiter.allow(rateKey);
          if (!toolRate.allowed) {
            const body = JSON.stringify({
              error: 'Expensive tool rate limit exceeded.',
              bucket: 'expensive_tools',
              tool: toolName,
            });
            res.writeHead(429, {
              'Content-Type': 'application/json',
              'Retry-After': String(toolRate.retryAfterSec),
              'X-RateLimit-Limit': String(toolRate.limit),
              'X-RateLimit-Remaining': '0',
              'X-RateLimit-Reset': String(toolRate.resetSec),
              'Content-Length': Buffer.byteLength(body),
              'X-Request-Id': requestId,
            });
            res.end(body);
            return;
          }
          releaseExpensive = expensiveToolSemaphore.tryAcquire(rateKey);
          if (!releaseExpensive) {
            const body = JSON.stringify({
              error: 'Too many concurrent expensive tool calls.',
              bucket: 'expensive_tools_concurrency',
              tool: toolName,
            });
            res.writeHead(429, {
              'Content-Type': 'application/json',
              'Retry-After': '2',
              'Content-Length': Buffer.byteLength(body),
              'X-Request-Id': requestId,
            });
            res.end(body);
            return;
          }
        }
      }
    }

    try {
      const server = createDevFlowMcpServer({
        repo,
        embedder,
        scope: effectiveScope,
        defaultMinScore: config.ragMinSimilarity,
        defaultTopK: config.ragTopK,
        maxContextChars: config.maxContextChars,
        maxNeighborNodes: config.maxNeighborNodes,
        tenantKey,
        readinessCache,
        frontierCache,
        byok,
        grantedScopes,
      });
      const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      await server.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
    } finally {
      if (releaseExpensive) {
        releaseExpensive();
      }
      if (method !== 'GET' && releaseSse) {
        releaseSse();
      }
    }

    logger.info('mcp_request_handled', {
      request_id: requestId,
      transport: 'http',
      auth_mode: authMode,
      path: url.pathname,
      status: res.statusCode,
      latency_ms: Date.now() - startedAt,
      tenant_key: tenantKey,
      projects_count: effectiveScope.allowed_projects.length,
    });
  });
}
