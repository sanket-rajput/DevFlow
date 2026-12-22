import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { z } from 'zod';

const MAX_CIMD_BYTES = 64 * 1024;
const CIMD_TIMEOUT_MS = 3000;
const CIMD_CACHE_TTL_MS = 5 * 60 * 1000;

export const ClientMetadataDocumentSchema = z.object({
  client_id: z.string().url(),
  client_name: z.string().min(1).default('MCP Client'),
  redirect_uris: z.array(z.string().url()).min(1),
  application_type: z.enum(['web', 'native']).optional(),
});

export type ClientMetadataDocument = z.infer<typeof ClientMetadataDocumentSchema>;

interface CacheEntry {
  doc: ClientMetadataDocument;
  expiresAt: number;
}

const cimdCache = new Map<string, CacheEntry>();

export function isBlockedIpAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map((p) => Number(p));
    const [a = 0, b = 0] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local
    if (lower.startsWith('fe80:')) return true; // link-local
    if (lower.startsWith('::ffff:')) {
      return isBlockedIpAddress(lower.slice(7));
    }
    return false;
  }
  return true;
}

export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === 'https:') {
      return true;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function assertSafeExternalHttpsUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('CIMD client_id must use HTTPS.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('CIMD host is blocked (loopback/internal hostname).');
  }

  if (isIP(hostname) !== 0) {
    if (isBlockedIpAddress(hostname)) {
      throw new Error('CIMD IP address is blocked (private/loopback/link-local).');
    }
    return parsed;
  }

  const resolved = await lookup(hostname, { all: true });
  if (resolved.length === 0) {
    throw new Error('CIMD hostname did not resolve.');
  }
  for (const record of resolved) {
    if (isBlockedIpAddress(record.address)) {
      throw new Error('CIMD hostname resolves to a blocked private/loopback IP.');
    }
  }
  return parsed;
}

/**
 * Fetches and validates an OAuth Client ID Metadata Document (CIMD) with strict SSRF protection,
 * 3-second timeout, 64 KB response cap, and 5-minute memory caching.
 */
export async function fetchClientMetadataDocument(
  clientIdUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<ClientMetadataDocument> {
  const cached = cimdCache.get(clientIdUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.doc;
  }

  const safeUrl = await assertSafeExternalHttpsUrl(clientIdUrl);
  const response = await fetchFn(safeUrl.toString(), {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(CIMD_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`CIMD fetch failed with HTTP ${response.status}.`);
  }

  const contentLength = Number(response.headers.get('content-length') ?? '0');
  if (contentLength > MAX_CIMD_BYTES) {
    throw new Error('CIMD response exceeds 64 KB limit.');
  }

  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_CIMD_BYTES) {
    throw new Error('CIMD response body exceeds 64 KB limit.');
  }

  const parsedJson: unknown = JSON.parse(text);
  const doc = ClientMetadataDocumentSchema.parse(parsedJson);
  if (doc.client_id !== clientIdUrl) {
    throw new Error('CIMD client_id does not match fetched URL.');
  }
  for (const uri of doc.redirect_uris) {
    if (!isAllowedRedirectUri(uri)) {
      throw new Error(`CIMD contains disallowed redirect_uri: ${uri}`);
    }
  }

  cimdCache.set(clientIdUrl, { doc, expiresAt: Date.now() + CIMD_CACHE_TTL_MS });
  return doc;
}

export function clearCimdCache(): void {
  cimdCache.clear();
}
