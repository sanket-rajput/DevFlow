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
  MCP_MAX_CONTEXT_CHARS: z.coerce.number().int().min(500).max(50000).default(8000),
  BYOK_STRICT_MODE: BooleanStringSchema.default(false),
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
  maxContextChars: number;
  byokStrictMode: boolean;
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
  'MCP_MAX_CONTEXT_CHARS',
  'BYOK_STRICT_MODE',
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
    maxContextChars: parsed.MCP_MAX_CONTEXT_CHARS,
    byokStrictMode: parsed.BYOK_STRICT_MODE,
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
