import { createHmac, randomUUID } from 'node:crypto';
import { safeTimingEquals } from './crypto.js';

export interface DevFlowAccessTokenClaims {
  iss: string;
  aud: string;
  sub: string;
  tenant_key: string;
  client_id: string;
  scope: string;
  jti: string;
  iat: number;
  exp: number;
  token_use: 'access';
}

export interface IssueAccessTokenParams {
  secret: string;
  issuer: string;
  audience: string;
  tenantKey: string;
  clientId: string;
  scope: string;
  ttlSeconds: number;
  nowSeconds?: number;
}

export interface VerifyAccessTokenParams {
  token: string;
  secret: string;
  expectedIssuer: string;
  expectedAudience: string;
  nowSeconds?: number;
}

function base64UrlEncodeJson(value: object): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function signHs256(signingInput: string, secret: string): string {
  return createHmac('sha256', secret).update(signingInput, 'ascii').digest('base64url');
}

/**
 * Issues a short-lived RFC 7519 HS256 access token strictly bound to `iss` and `aud`.
 * Never includes raw Jira tokens, emails, or API keys.
 */
export function issueAccessToken(params: IssueAccessTokenParams): {
  token: string;
  expiresIn: number;
  claims: DevFlowAccessTokenClaims;
} {
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const claims: DevFlowAccessTokenClaims = {
    iss: params.issuer,
    aud: params.audience,
    sub: params.tenantKey,
    tenant_key: params.tenantKey,
    client_id: params.clientId,
    scope: params.scope,
    jti: randomUUID(),
    iat: now,
    exp: now + params.ttlSeconds,
    token_use: 'access',
  };

  const headerB64 = base64UrlEncodeJson({ alg: 'HS256', typ: 'JWT' });
  const payloadB64 = base64UrlEncodeJson(claims);
  const signingInput = `${headerB64}.${payloadB64}`;
  const signatureB64 = signHs256(signingInput, params.secret);

  return {
    token: `${signingInput}.${signatureB64}`,
    expiresIn: params.ttlSeconds,
    claims,
  };
}

/**
 * Verifies a DevFlow HS256 access token. Rejects wrong alg, ID tokens, wrong iss/aud,
 * tampered signatures, and expired tokens.
 */
export function verifyAccessToken(
  params: VerifyAccessTokenParams,
): { ok: true; claims: DevFlowAccessTokenClaims } | { ok: false; error: string } {
  const parts = params.token.split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'Malformed JWT structure.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) {
    return { ok: false, error: 'Empty JWT segment.' };
  }

  let header: { alg?: unknown; typ?: unknown };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: unknown;
      typ?: unknown;
    };
  } catch {
    return { ok: false, error: 'Invalid JWT header encoding.' };
  }

  if (header.alg !== 'HS256' || (header.typ !== undefined && header.typ !== 'JWT')) {
    return { ok: false, error: 'Unsupported JWT algorithm or type.' };
  }

  const expectedSig = signHs256(`${headerB64}.${payloadB64}`, params.secret);
  if (!safeTimingEquals(sigB64, expectedSig)) {
    return { ok: false, error: 'Invalid JWT signature.' };
  }

  let rawClaims: Record<string, unknown>;
  try {
    rawClaims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
  } catch {
    return { ok: false, error: 'Invalid JWT payload encoding.' };
  }

  // Reject ID tokens or tokens missing explicit access usage marker
  if (rawClaims['token_use'] !== 'access') {
    return { ok: false, error: 'Token is not a DevFlow access token.' };
  }
  if (rawClaims['iss'] !== params.expectedIssuer) {
    return { ok: false, error: 'Invalid token issuer.' };
  }
  if (rawClaims['aud'] !== params.expectedAudience) {
    return { ok: false, error: 'Invalid token audience.' };
  }

  const exp = typeof rawClaims['exp'] === 'number' ? rawClaims['exp'] : NaN;
  const iat = typeof rawClaims['iat'] === 'number' ? rawClaims['iat'] : NaN;
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(exp) || exp <= now) {
    return { ok: false, error: 'Token has expired.' };
  }
  if (!Number.isFinite(iat) || iat > now + 60) {
    return { ok: false, error: 'Token issued-at timestamp is invalid.' };
  }

  const tenantKey = rawClaims['tenant_key'];
  const sub = rawClaims['sub'];
  const clientId = rawClaims['client_id'];
  const scope = rawClaims['scope'];
  const jti = rawClaims['jti'];

  if (
    typeof tenantKey !== 'string' ||
    typeof sub !== 'string' ||
    typeof clientId !== 'string' ||
    typeof scope !== 'string' ||
    typeof jti !== 'string'
  ) {
    return { ok: false, error: 'Missing required access token claims.' };
  }

  return {
    ok: true,
    claims: {
      iss: params.expectedIssuer,
      aud: params.expectedAudience,
      sub,
      tenant_key: tenantKey,
      client_id: clientId,
      scope,
      jti,
      iat,
      exp,
      token_use: 'access',
    },
  };
}
