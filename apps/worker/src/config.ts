import { z } from 'zod';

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

const RawWorkerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3002),
  DATABASE_URL: z.string().min(1).optional(),
  USE_IN_MEMORY_DB: BooleanStringSchema.default(true),
  JIRA_BASE_URL: z.string().url().optional(),
  JIRA_SITE_URL: z.string().url().optional(),
  JIRA_EMAIL: z.string().email().optional(),
  JIRA_API_TOKEN: z.string().min(1).optional(),
  JIRA_PROJECT_KEY: z.string().min(1).optional(),
  JIRA_PROJECTS: z.string().min(1).optional(),
  JIRA_POLL_INTERVAL_MS: z.coerce.number().int().min(0).default(0),
  JIRA_WEBHOOK_SECRET: z.string().min(1).optional(),
  BACKFILL_ADMIN_TOKEN: z.string().min(1).optional(),
  ENABLE_JIRA_WRITEBACK: BooleanStringSchema.default(false),
  WEBHOOK_COALESCE_ENABLED: BooleanStringSchema.default(false),
  ALLOWED_PROJECTS: z.string().optional(),
  ALLOWED_GROUPS: z.string().optional(),
  EMBEDDING_MODEL: z.string().min(1).default('Xenova/all-MiniLM-L6-v2'),
  EMBEDDING_DIM: z.coerce.number().int().positive().default(384),
  USE_DETERMINISTIC_EMBEDDER: BooleanStringSchema.default(false),
  RAG_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.45),
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(6),
});

export interface WorkerConfig {
  nodeEnv: 'development' | 'production' | 'test';
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  port: number;
  databaseUrl: string | undefined;
  useInMemoryDb: boolean;
  jiraBaseUrl: string | undefined;
  jiraEmail: string | undefined;
  jiraApiToken: string | undefined;
  jiraProjectKey: string | undefined;
  jiraProjects: string[];
  jiraPollIntervalMs: number;
  jiraWebhookSecret: string | undefined;
  backfillAdminToken: string | undefined;
  enableJiraWriteback: boolean;
  webhookCoalesceEnabled: boolean;
  defaultAllowedProjects: string[];
  defaultAllowedGroups: string[];
  embeddingModel: string;
  embeddingDim: number;
  useDeterministicEmbedder: boolean;
  ragMinSimilarity: number;
  ragTopK: number;
}

const COMMENT_SAFE_KEYS = new Set([
  'NODE_ENV',
  'LOG_LEVEL',
  'PORT',
  'USE_IN_MEMORY_DB',
  'JIRA_PROJECT_KEY',
  'JIRA_PROJECTS',
  'JIRA_POLL_INTERVAL_MS',
  'ENABLE_JIRA_WRITEBACK',
  'WEBHOOK_COALESCE_ENABLED',
  'EMBEDDING_MODEL',
  'EMBEDDING_DIM',
  'USE_DETERMINISTIC_EMBEDDER',
  'RAG_MIN_SIMILARITY',
  'RAG_TOP_K',
  'ALLOWED_PROJECTS',
  'ALLOWED_GROUPS',
]);

function parseCsv(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const sanitizedEnv: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(env)) {
    if (!value) {
      sanitizedEnv[key] = undefined;
      continue;
    }
    const cleaned = COMMENT_SAFE_KEYS.has(key) ? stripInlineComment(value) : value.trim();
    sanitizedEnv[key] = cleaned.length > 0 ? cleaned : undefined;
  }

  const parsed = RawWorkerEnvSchema.parse(sanitizedEnv);
  const jiraBaseUrl = parsed.JIRA_BASE_URL ?? parsed.JIRA_SITE_URL;

  if (!parsed.USE_IN_MEMORY_DB && !parsed.DATABASE_URL) {
    throw new Error('DATABASE_URL is required when USE_IN_MEMORY_DB is false.');
  }

  const jiraProjects =
    parseCsv(parsed.JIRA_PROJECTS).length > 0
      ? parseCsv(parsed.JIRA_PROJECTS)
      : parsed.JIRA_PROJECT_KEY
        ? [parsed.JIRA_PROJECT_KEY]
        : [];

  const defaultAllowedProjects =
    parseCsv(parsed.ALLOWED_PROJECTS).length > 0
      ? parseCsv(parsed.ALLOWED_PROJECTS)
      : jiraProjects.length > 0
        ? jiraProjects
        : ['DEV'];

  return {
    nodeEnv: parsed.NODE_ENV,
    logLevel: parsed.LOG_LEVEL,
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL,
    useInMemoryDb: parsed.USE_IN_MEMORY_DB,
    jiraBaseUrl,
    jiraEmail: parsed.JIRA_EMAIL,
    jiraApiToken: parsed.JIRA_API_TOKEN,
    jiraProjectKey: parsed.JIRA_PROJECT_KEY ?? jiraProjects[0],
    jiraProjects,
    jiraPollIntervalMs: parsed.JIRA_POLL_INTERVAL_MS,
    jiraWebhookSecret: parsed.JIRA_WEBHOOK_SECRET,
    backfillAdminToken: parsed.BACKFILL_ADMIN_TOKEN,
    enableJiraWriteback: parsed.ENABLE_JIRA_WRITEBACK,
    webhookCoalesceEnabled: parsed.WEBHOOK_COALESCE_ENABLED,
    defaultAllowedProjects,
    defaultAllowedGroups: parseCsv(parsed.ALLOWED_GROUPS),
    embeddingModel: parsed.EMBEDDING_MODEL,
    embeddingDim: parsed.EMBEDDING_DIM,
    useDeterministicEmbedder: parsed.USE_DETERMINISTIC_EMBEDDER,
    ragMinSimilarity: parsed.RAG_MIN_SIMILARITY,
    ragTopK: parsed.RAG_TOP_K,
  };
}
