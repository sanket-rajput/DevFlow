/**
 * DevFlow Cloudflare Edge Router (Option B: zero-downtime website + EC2 MCP backend).
 *
 * Routes dynamic backend paths (/mcp*, /oauth/*, /.well-known/*, /api/*, /webhooks/*, /sync/*)
 * to the EC2 origin while letting Cloudflare Pages serve /, /dashboard, video, audio, and assets
 * even if the EC2 instance stops or reboots.
 */

const BACKEND_PREFIXES = ['/mcp', '/oauth/', '/.well-known/', '/api/', '/webhooks/', '/sync/'];

function isBackendPath(pathname) {
  return BACKEND_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    if (!isBackendPath(incomingUrl.pathname)) {
      return fetch(request);
    }

    const originHost = env.ORIGIN_HOST || 'origin.devflow.project7.me';
    const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, `https://${originHost}`);

    const headers = new Headers(request.headers);
    headers.set('Host', originHost);
    headers.set('X-Forwarded-Host', incomingUrl.host);
    headers.set('X-Forwarded-Proto', 'https');
    const clientIp = request.headers.get('CF-Connecting-IP');
    if (clientIp) {
      headers.set('X-Real-IP', clientIp);
    }

    const init = {
      method: request.method,
      headers,
      redirect: 'manual',
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
    }

    try {
      const response = await fetch(targetUrl.toString(), init);
      const outHeaders = new Headers(response.headers);
      outHeaders.set('Cache-Control', outHeaders.get('Cache-Control') || 'no-store');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: outHeaders,
      });
    } catch {
      const body = JSON.stringify({
        error: 'origin_unavailable',
        error_description:
          'DevFlow MCP backend origin is temporarily unreachable. Static site remains online on Cloudflare Pages.',
      });
      return new Response(body, {
        status: 503,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'Retry-After': '30',
        },
      });
    }
  },
};
