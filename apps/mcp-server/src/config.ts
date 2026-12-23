import { z } from 'zod';
import type { AclScope } from '@devflow/shared';

function stripInlineComment(value: string): string {
  return value.replace(/\s+#.*$/, '').trim();
}

const BooleanStringSchema = z.union([z.boolean(), z.string()]).transform((value) => {
  if (typeof value === 'boolean') {
    return value;
  }
  const normalized = stripInlineComment(value).toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
});

const AclScopeConfigSchema = z.object({
  allowed_projects: z.array(z.string().min(1)),
  allowed_groups: z.array(z.string().min(1)),
});

const RawMcpEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  MCP_TRANSPORT: z.enum(['stdio', 'http']).default('stdio'),
  MCP_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  MCP_BEARER_TOKEN: z.string().min(1).optional(),
  MCP_AUTH_SCOPES_JSON: z.string().min(2).optional(),
  MCP_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(10000).default(60),
  MCP_SSE_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(2000).default(20),
  MCP_SSE_MAX_CONCURRENT_PER_TENANT: z.coerce.number().int().min(1).max(100).default(4),
  MCP_EXPENSIVE_TOOL_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(2000).default(20),
  MCP_EXPENSIVE_TOOL_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(4),
  MCP_MAX_NEIGHBOR_NODES: z.coerce.number().int().min(1).max(200).default(50),
  MCP_READ_CACHE_TTL_MS: z.coerce.number().int().min(0).max(300000).default(15000),
  MCP_MAX_CONTEXT_CHARS: z.coerce.number().int().min(500).max(50000).default(8000),
  LEGACY_BEARER_ALLOWED_SCOPES: z.string().default('jira:read'),
  ALLOW_LEGACY_BEARER: BooleanStringSchema.default(true),
  BYOK_STRICT_MODE: BooleanStringSchema.default(false),
  OAUTH_ENABLED: BooleanStringSchema.default(false),
  PUBLIC_BASE_URL: z.string().url().default('https://devflow.project7.me'),
  OAUTH_JWT_SECRET: z.string().min(16).optional(),
  CREDENTIAL_ENCRYPTION_KEY: z.string().min(32).optional(),
  CREDENTIAL_ENCRYPTION_KEY_VERSION: z.string().min(1).max(32).default('v1'),
  CREDENTIAL_ENCRYPTION_PREVIOUS_KEY: z.string().min(32).optional(),
  CREDENTIAL_ENCRYPTION_PREVIOUS_KEY_VERSION: z.string().min(1).max(32).default('v0'),
  OAUTH_ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(86400).default(3600),
  OAUTH_REFRESH_TOKEN_TTL_SEC: z.coerce.number().int().min(300).max(7776000).default(2592000),
  OAUTH_CODE_TTL_SEC: z.coerce.number().int().min(30).max(600).default(300),
  OAUTH_REGISTER_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(600).default(20),
  OAUTH_AUTHORIZE_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(600).default(30),
  OAUTH_TOKEN_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(600).default(30),
  ATLASSIAN_CLIENT_ID: z.string().min(1).optional(),
  ATLASSIAN_CLIENT_SECRET: z.string().min(1).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  USE_IN_MEMORY_DB: BooleanStringSchema.default(true),
  JIRA_BASE_URL: z.string().url().optional(),
  JIRA_SITE_URL: z.string().url().optional(),
  JIRA_EMAIL: z.string().email().optional(),
  JIRA_API_TOKEN: z.string().min(1).optional(),
  ALLOWED_PROJECTS: z.string().default('DEV'),
  ALLOWED_GROUPS: z.string().default('backend'),
  EMBEDDING_MODEL: z.string().min(1).default('Xenova/all-MiniLM-L6-v2'),
  EMBEDDING_DIM: z.coerce.number().int().positive().default(384),
  USE_DETERMINISTIC_EMBEDDER: BooleanStringSchema.default(false),
  RAG_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.45),
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(6),
});

export interface McpServerConfig {
  nodeEnv: 'development' | 'production' | 'test';
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  transport: 'stdio' | 'http';
  port: number;
  bearerToken: string | undefined;
  tokenScopes: ReadonlyMap<string, AclScope>;
  rateLimitPerMin: number;
  sseRateLimitPerMin: number;
  sseMaxConcurrentPerTenant: number;
  expensiveToolRateLimitPerMin: number;
  expensiveToolMaxConcurrency: number;
  maxNeighborNodes: number;
  readCacheTtlMs: number;
  maxContextChars: number;
  legacyBearerAllowedScopes: readonly string[];
  allowLegacyBearer: boolean;
  byokStrictMode: boolean;
  oauthEnabled: boolean;
  publicBaseUrl: string;
  oauthJwtSecret: string;
  credentialEncryptionKey: string | undefined;
  credentialEncryptionKeyVersion: string;
  credentialEncryptionPreviousKey: string | undefined;
  credentialEncryptionPreviousKeyVersion: string;
  oauthAccessTokenTtlSec: number;
  oauthRefreshTokenTtlSec: number;
  oauthCodeTtlSec: number;
  oauthRegisterRateLimitPerMin: number;
  oauthAuthorizeRateLimitPerMin: number;
  oauthTokenRateLimitPerMin: number;
  atlassianClientId: string | undefined;
  atlassianClientSecret: string | undefined;
  databaseUrl: string | undefined;
  useInMemoryDb: boolean;
  jiraBaseUrl: string | undefined;
  jiraEmail: string | undefined;
  jiraApiToken: string | undefined;
  defaultScope: AclScope;
  embeddingModel: string;
  embeddingDim: number;
  useDeterministicEmbedder: boolean;
  ragMinSimilarity: number;
  ragTopK: number;
}

const COMMENT_SAFE_KEYS = new Set([
  'NODE_ENV',
  'LOG_LEVEL',
  'MCP_TRANSPORT',
  'MCP_PORT',
  'MCP_RATE_LIMIT_PER_MIN',
  'MCP_SSE_RATE_LIMIT_PER_MIN',
  'MCP_SSE_MAX_CONCURRENT_PER_TENANT',
  'MCP_EXPENSIVE_TOOL_RATE_LIMIT_PER_MIN',
  'MCP_EXPENSIVE_TOOL_MAX_CONCURRENCY',
  'MCP_MAX_NEIGHBOR_NODES',
  'MCP_READ_CACHE_TTL_MS',
  'MCP_MAX_CONTEXT_CHARS',
  'LEGACY_BEARER_ALLOWED_SCOPES',
  'ALLOW_LEGACY_BEARER',
  'BYOK_STRICT_MODE',
  'OAUTH_ENABLED',
  'OAUTH_ACCESS_TOKEN_TTL_SEC',
  'OAUTH_REFRESH_TOKEN_TTL_SEC',
  'OAUTH_CODE_TTL_SEC',
  'OAUTH_REGISTER_RATE_LIMIT_PER_MIN',
  'OAUTH_AUTHORIZE_RATE_LIMIT_PER_MIN',
  'OAUTH_TOKEN_RATE_LIMIT_PER_MIN',
  'USE_IN_MEMORY_DB',
  'ALLOWED_PROJECTS',
  'ALLOWED_GROUPS',
  'EMBEDDING_MODEL',
  'EMBEDDING_DIM',
  'USE_DETERMINISTIC_EMBEDDER',
  'RAG_MIN_SIMILARITY',
  'RAG_TOP_K',
]);

function parseCsvList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function loadMcpConfig(env: NodeJS.ProcessEnv = process.env): McpServerConfig {
  const sanitizedEnv: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    if (!value) {
      sanitizedEnv[key] = undefined;
      continue;
    }
    const cleaned = COMMENT_SAFE_KEYS.has(key) ? stripInlineComment(value) : value.trim();
    sanitizedEnv[key] = cleaned.length > 0 ? cleaned : undefined;
  }

  const parsed = RawMcpEnvSchema.parse(sanitizedEnv);
  if (!parsed.USE_IN_MEMORY_DB && !parsed.DATABASE_URL) {
    throw new Error('DATABASE_URL is required when USE_IN_MEMORY_DB is false.');
  }

  if (!parsed.ALLOW_LEGACY_BEARER && !parsed.OAUTH_ENABLED) {
    throw new Error('ALLOW_LEGACY_BEARER=false requires OAUTH_ENABLED=true.');
  }

  if (parsed.OAUTH_ENABLED && parsed.NODE_ENV === 'production') {
    if (!parsed.OAUTH_JWT_SECRET) {
      throw new Error('OAUTH_JWT_SECRET is required in production when OAUTH_ENABLED=true.');
    }
    if (!parsed.CREDENTIAL_ENCRYPTION_KEY) {
      throw new Error(
        'CREDENTIAL_ENCRYPTION_KEY is required in production when OAUTH_ENABLED=true.',
      );
    }
  }

  const tokenScopes = new Map<string, AclScope>();
  if (parsed.MCP_AUTH_SCOPES_JSON) {
    const rawMap: unknown = JSON.parse(parsed.MCP_AUTH_SCOPES_JSON);
    const validatedMap = z.record(z.string().min(1), AclScopeConfigSchema).parse(rawMap);
    for (const [token, scope] of Object.entries(validatedMap)) {
      tokenScopes.set(token, scope);
    }
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    logLevel: parsed.LOG_LEVEL,
    transport: parsed.MCP_TRANSPORT,
    port: parsed.MCP_PORT,
    bearerToken: parsed.MCP_BEARER_TOKEN,
    tokenScopes,
    rateLimitPerMin: parsed.MCP_RATE_LIMIT_PER_MIN,
    sseRateLimitPerMin: parsed.MCP_SSE_RATE_LIMIT_PER_MIN,
    sseMaxConcurrentPerTenant: parsed.MCP_SSE_MAX_CONCURRENT_PER_TENANT,
    expensiveToolRateLimitPerMin: parsed.MCP_EXPENSIVE_TOOL_RATE_LIMIT_PER_MIN,
    expensiveToolMaxConcurrency: parsed.MCP_EXPENSIVE_TOOL_MAX_CONCURRENCY,
    maxNeighborNodes: parsed.MCP_MAX_NEIGHBOR_NODES,
    readCacheTtlMs: parsed.MCP_READ_CACHE_TTL_MS,
    maxContextChars: parsed.MCP_MAX_CONTEXT_CHARS,
    legacyBearerAllowedScopes: parseCsvList(parsed.LEGACY_BEARER_ALLOWED_SCOPES),
    allowLegacyBearer: parsed.ALLOW_LEGACY_BEARER,
    byokStrictMode: parsed.BYOK_STRICT_MODE,
    oauthEnabled: parsed.OAUTH_ENABLED,
    publicBaseUrl: parsed.PUBLIC_BASE_URL.replace(/\/+$/, ''),
    oauthJwtSecret: parsed.OAUTH_JWT_SECRET ?? 'dev-only-insecure-jwt-secret-change-in-prod',
    credentialEncryptionKey: parsed.CREDENTIAL_ENCRYPTION_KEY,
    credentialEncryptionKeyVersion: parsed.CREDENTIAL_ENCRYPTION_KEY_VERSION,
    credentialEncryptionPreviousKey: parsed.CREDENTIAL_ENCRYPTION_PREVIOUS_KEY,
    credentialEncryptionPreviousKeyVersion: parsed.CREDENTIAL_ENCRYPTION_PREVIOUS_KEY_VERSION,
    oauthAccessTokenTtlSec: parsed.OAUTH_ACCESS_TOKEN_TTL_SEC,
    oauthRefreshTokenTtlSec: parsed.OAUTH_REFRESH_TOKEN_TTL_SEC,
    oauthCodeTtlSec: parsed.OAUTH_CODE_TTL_SEC,
    oauthRegisterRateLimitPerMin: parsed.OAUTH_REGISTER_RATE_LIMIT_PER_MIN,
    oauthAuthorizeRateLimitPerMin: parsed.OAUTH_AUTHORIZE_RATE_LIMIT_PER_MIN,
    oauthTokenRateLimitPerMin: parsed.OAUTH_TOKEN_RATE_LIMIT_PER_MIN,
    atlassianClientId: parsed.ATLASSIAN_CLIENT_ID,
    atlassianClientSecret: parsed.ATLASSIAN_CLIENT_SECRET,
    databaseUrl: parsed.DATABASE_URL,
    useInMemoryDb: parsed.USE_IN_MEMORY_DB,
    jiraBaseUrl: parsed.JIRA_BASE_URL ?? parsed.JIRA_SITE_URL,
    jiraEmail: parsed.JIRA_EMAIL,
    jiraApiToken: parsed.JIRA_API_TOKEN,
    defaultScope: {
      allowed_projects: parseCsvList(parsed.ALLOWED_PROJECTS),
      allowed_groups: parseCsvList(parsed.ALLOWED_GROUPS),
    },
    embeddingModel: parsed.EMBEDDING_MODEL,
    embeddingDim: parsed.EMBEDDING_DIM,
    useDeterministicEmbedder: parsed.USE_DETERMINISTIC_EMBEDDER,
    ragMinSimilarity: parsed.RAG_MIN_SIMILARITY,
    ragTopK: parsed.RAG_TOP_K,
  };
}
