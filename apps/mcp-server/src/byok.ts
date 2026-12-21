import type { IncomingHttpHeaders } from 'node:http';
import { computeContentHash } from '@devflow/shared';
import type { McpServerConfig } from './config.js';

export const BYOK_HEADERS = {
  baseUrl: 'x-jira-base-url',
  email: 'x-jira-email',
  apiToken: 'x-jira-api-token',
} as const;

export interface ByokCredentials {
  baseUrl: string;
  email: string;
  apiToken: string;
  source: 'headers' | 'env';
}

export type ByokResolution =
  | {
      ok: true;
      credentials: ByokCredentials;
      tenantKey: string;
    }
  | {
      ok: false;
      missing: string[];
      guidance: string;
    };

export class ByokMissingCredentialsError extends Error {
  readonly code = 'BYOK_CREDENTIALS_REQUIRED';
  readonly missing: string[];

  constructor(missing: string[], guidance: string) {
    super(guidance);
    this.name = 'ByokMissingCredentialsError';
    this.missing = missing;
  }
}

function readHeader(headers: IncomingHttpHeaders | undefined, key: string): string | undefined {
  if (!headers) {
    return undefined;
  }
  const value = headers[key];
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (Array.isArray(value) && typeof value[0] === 'string') {
    const trimmed = value[0].trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Derives a deterministic, non-PII tenant isolation key from the caller's Jira site
 * (and optionally email) without storing raw URLs, emails, or API tokens.
 */
export function deriveTenantKey(jiraBaseUrl: string, email?: string): string {
  const host = new URL(jiraBaseUrl).hostname.toLowerCase();
  const seed = email ? `${host}|${email.trim().toLowerCase()}` : host;
  return `tenant:${computeContentHash(seed).slice(0, 16)}`;
}

export function buildByokGuidance(missing: readonly string[]): string {
  const list = missing.join(', ');
  return (
    `BYOK Jira credentials required (missing or invalid: ${list}). ` +
    'Before calling Jira-backed DevFlow MCP tools, configure your own Jira Cloud credentials via ' +
    'HTTP headers (X-Jira-Base-Url, X-Jira-Email, X-Jira-Api-Token) or, for local stdio mode, ' +
    'environment variables (JIRA_BASE_URL or JIRA_SITE_URL, JIRA_EMAIL, JIRA_API_TOKEN). ' +
    'Call connect_jira_check after configuring to verify readiness.'
  );
}

/**
 * Resolves caller BYOK Jira credentials from HTTP headers, falling back to server env
 * ONLY when BYOK_STRICT_MODE is false/unset. Never leaks raw credential values.
 */
export function resolveByokCredentials(params: {
  headers?: IncomingHttpHeaders;
  config: McpServerConfig;
}): ByokResolution {
  const { headers, config } = params;

  const headerBaseUrl = readHeader(headers, BYOK_HEADERS.baseUrl);
  const headerEmail = readHeader(headers, BYOK_HEADERS.email);
  const headerToken = readHeader(headers, BYOK_HEADERS.apiToken);

  const hasAnyHeader = Boolean(headerBaseUrl || headerEmail || headerToken);

  if (hasAnyHeader || config.byokStrictMode) {
    const missing: string[] = [];
    if (!headerBaseUrl || !isValidHttpUrl(headerBaseUrl)) {
      missing.push('X-Jira-Base-Url');
    }
    if (!headerEmail || !headerEmail.includes('@')) {
      missing.push('X-Jira-Email');
    }
    if (!headerToken) {
      missing.push('X-Jira-Api-Token');
    }
    if (missing.length > 0 || !headerBaseUrl || !headerEmail || !headerToken) {
      return {
        ok: false,
        missing,
        guidance: buildByokGuidance(missing),
      };
    }

    const normalizedUrl = headerBaseUrl.replace(/\/+$/, '');
    return {
      ok: true,
      credentials: {
        baseUrl: normalizedUrl,
        email: headerEmail,
        apiToken: headerToken,
        source: 'headers',
      },
      tenantKey: deriveTenantKey(normalizedUrl),
    };
  }

  // Non-strict fallback to server env (local dev / single-tenant mode)
  const envMissing: string[] = [];
  if (!config.jiraBaseUrl || !isValidHttpUrl(config.jiraBaseUrl)) {
    envMissing.push('JIRA_BASE_URL/JIRA_SITE_URL');
  }
  if (!config.jiraEmail || !config.jiraEmail.includes('@')) {
    envMissing.push('JIRA_EMAIL');
  }
  if (!config.jiraApiToken) {
    envMissing.push('JIRA_API_TOKEN');
  }
  if (envMissing.length > 0 || !config.jiraBaseUrl || !config.jiraEmail || !config.jiraApiToken) {
    return {
      ok: false,
      missing: envMissing,
      guidance: buildByokGuidance(envMissing),
    };
  }

  const normalizedUrl = config.jiraBaseUrl.replace(/\/+$/, '');
  return {
    ok: true,
    credentials: {
      baseUrl: normalizedUrl,
      email: config.jiraEmail,
      apiToken: config.jiraApiToken,
      source: 'env',
    },
    tenantKey: deriveTenantKey(normalizedUrl),
  };
}
