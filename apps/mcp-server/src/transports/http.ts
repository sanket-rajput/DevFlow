import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { type AclScope, type DevFlowRepository, createLogger } from '@devflow/shared';
import { resolveByokCredentials } from '../byok.js';
import type { McpServerConfig } from '../config.js';
import { MCP_SERVER_NAME, MCP_SERVER_VERSION, createDevFlowMcpServer } from '../server.js';
import type { QueryEmbedder } from '../tools/handlers.js';

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function resolveBearerScope(
  authHeader: string | undefined,
  config: McpServerConfig,
): { tokenId: string; scope: AclScope } | null {
  const requiresAuth = Boolean(config.bearerToken || config.tokenScopes.size > 0);
  if (!requiresAuth) {
    return { tokenId: 'anonymous', scope: config.defaultScope };
  }

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const provided = authHeader.slice(7).trim();

  for (const [token, scope] of config.tokenScopes.entries()) {
    if (safeEquals(provided, token)) {
      return { tokenId: token.slice(0, 8), scope };
    }
  }

  if (config.bearerToken && safeEquals(provided, config.bearerToken)) {
    return { tokenId: 'default-bearer', scope: config.defaultScope };
  }

  return null;
}

class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly windowMs = 60_000;

  constructor(private readonly maxPerMinute: number) {}

  allow(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const recent = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxPerMinute) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, recent);
      return { allowed: false, retryAfterSec };
    }

    recent.push(now);
    this.buckets.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  }
}

export function createMcpHttpServer(params: {
  config: McpServerConfig;
  repo: DevFlowRepository;
  embedder: QueryEmbedder;
}) {
  const { config, repo, embedder } = params;
  const rateLimiter = new SlidingWindowRateLimiter(config.rateLimitPerMin);
  const logger = createLogger({ service: MCP_SERVER_NAME, level: config.logLevel });

  return createServer(async (req, res) => {
    const startedAt = Date.now();
    const requestId =
      typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
        ? req.headers['x-request-id'].trim()
        : randomUUID();
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (method === 'GET' && (url.pathname === '/health' || url.pathname === '/mcp/health')) {
      const body = JSON.stringify({
        status: 'ok',
        service: MCP_SERVER_NAME,
        version: MCP_SERVER_VERSION,
        transport: 'http',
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
      logger.info('http_request', {
        request_id: requestId,
        transport: 'http',
        path: url.pathname,
        status: 404,
        latency_ms: Date.now() - startedAt,
      });
      return;
    }

    const authHeader =
      typeof req.headers['authorization'] === 'string' ? req.headers['authorization'] : undefined;
    const caller = resolveBearerScope(authHeader, config);
    if (!caller) {
      const body = JSON.stringify({
        error: 'Unauthorized: invalid or missing Bearer token.',
        guidance:
          'Provide Authorization: Bearer <token> and BYOK Jira headers (X-Jira-Base-Url, X-Jira-Email, X-Jira-Api-Token).',
      });
      res.writeHead(401, {
        'Content-Type': 'application/json',
        'WWW-Authenticate': 'Bearer',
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

    const byok = resolveByokCredentials({ headers: req.headers, config });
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

    const rateKey = byok.ok ? `${caller.tokenId}:${byok.tenantKey}` : caller.tokenId;
    const rate = rateLimiter.allow(rateKey);
    if (!rate.allowed) {
      const body = JSON.stringify({ error: 'Rate limit exceeded.' });
      res.writeHead(429, {
        'Content-Type': 'application/json',
        'Retry-After': String(rate.retryAfterSec),
        'Content-Length': Buffer.byteLength(body),
        'X-Request-Id': requestId,
      });
      res.end(body);
      logger.warn('mcp_rate_limited', {
        request_id: requestId,
        transport: 'http',
        path: url.pathname,
        status: 429,
        latency_ms: Date.now() - startedAt,
      });
      return;
    }

    const effectiveScope: AclScope =
      byok.ok && config.byokStrictMode
        ? {
            allowed_projects: [...caller.scope.allowed_projects],
            allowed_groups: [...new Set([...caller.scope.allowed_groups, byok.tenantKey])],
          }
        : caller.scope;

    const server = createDevFlowMcpServer({
      repo,
      embedder,
      scope: effectiveScope,
      defaultMinScore: config.ragMinSimilarity,
      defaultTopK: config.ragTopK,
      maxContextChars: config.maxContextChars,
      byok,
    });
    const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res);

    logger.info('mcp_request_handled', {
      request_id: requestId,
      transport: 'http',
      path: url.pathname,
      status: res.statusCode,
      latency_ms: Date.now() - startedAt,
      tenant_key: byok.ok ? byok.tenantKey : null,
      projects_count: effectiveScope.allowed_projects.length,
    });
  });
}
