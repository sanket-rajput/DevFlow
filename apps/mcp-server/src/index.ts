import { fileURLToPath } from 'node:url';
import {
  DEV_140_BLOCKER,
  DEV_142_READY,
  DEV_143_BLOCKED,
  DEV_144_AMBIGUOUS,
  InMemoryRepository,
  SAMPLE_MEMORY_EDGES,
  SAMPLE_MEMORY_NODES,
  createOAuthStore,
  createRepository,
} from '@devflow/shared';
import { type EncryptionKeyring, JiraCredentialVault, parseEncryptionKey } from './auth/index.js';
import { loadMcpConfig } from './config.js';
import { LocalHashQueryEmbedder } from './tools/handlers.js';
import { createMcpHttpServer } from './transports/http.js';
import { startStdioMcpServer } from './transports/stdio.js';

export * from './config.js';
export * from './byok.js';
export * from './server.js';
export * from './tools/handlers.js';
export * from './transports/http.js';
export * from './transports/stdio.js';

async function seedInMemoryIfDev(repo: InMemoryRepository, embedder: LocalHashQueryEmbedder) {
  await repo.upsertProject({ project_key: 'DEV', name: 'DevFlow Engineering' });
  await repo.upsertIssue(DEV_140_BLOCKER);
  await repo.upsertIssue(DEV_142_READY);
  await repo.upsertIssue(DEV_143_BLOCKED);
  await repo.upsertIssue(DEV_144_AMBIGUOUS);
  await repo.upsertIssueLinks([
    { source_key: 'DEV-143', target_key: 'DEV-140', link_type: 'is_blocked_by' },
    { source_key: 'DEV-142', target_key: 'DEV-143', link_type: 'relates_to' },
  ]);

  const contents = [
    {
      id: 'seed-142-ac',
      issue_key: 'DEV-142',
      project_key: 'DEV',
      section: 'acceptance_criteria' as const,
      source_id: 'ac-1',
      content:
        'Reject requests missing X-Hub-Signature with HTTP 401 and verify via timingSafeEqual.',
      content_hash: DEV_142_READY.content_hash,
      acl_groups: ['backend'],
      updated_at: DEV_142_READY.updated_at,
    },
    {
      id: 'seed-142-desc',
      issue_key: 'DEV-142',
      project_key: 'DEV',
      section: 'summary_description' as const,
      source_id: 'desc-1',
      content: DEV_142_READY.description_clean,
      content_hash: DEV_142_READY.content_hash,
      acl_groups: ['backend'],
      updated_at: DEV_142_READY.updated_at,
    },
  ];
  const vectors = await embedder.embedTexts(contents.map((c) => c.content));
  await repo.upsertChunks(
    contents.map((chunk, idx) => ({
      ...chunk,
      embedding: vectors[idx] ?? [],
    })),
  );

  for (const node of SAMPLE_MEMORY_NODES) {
    await repo.recordMemoryNode({ ...node });
  }
  for (const edge of SAMPLE_MEMORY_EDGES) {
    await repo.upsertMemoryEdgeDirect(edge);
  }
}

async function startIfMain(): Promise<void> {
  const isMain = process.argv[1] === fileURLToPath(import.meta.url);
  if (!isMain) {
    return;
  }

  const config = loadMcpConfig();
  const repo = createRepository({
    databaseUrl: config.databaseUrl,
    useInMemory: config.useInMemoryDb,
  });
  const embedder = new LocalHashQueryEmbedder(config.embeddingDim);

  if (repo instanceof InMemoryRepository) {
    await seedInMemoryIfDev(repo, embedder);
  }

  if (config.transport === 'stdio') {
    startStdioMcpServer({ config, repo, embedder });
    return;
  }

  const oauthStore = config.oauthEnabled
    ? createOAuthStore({
        databaseUrl: config.databaseUrl,
        useInMemory: config.useInMemoryDb,
      })
    : undefined;

  const keyring: EncryptionKeyring | undefined = config.credentialEncryptionKey
    ? {
        current: {
          kid: config.credentialEncryptionKeyVersion,
          key: parseEncryptionKey(config.credentialEncryptionKey),
        },
        previous: config.credentialEncryptionPreviousKey
          ? {
              kid: config.credentialEncryptionPreviousKeyVersion,
              key: parseEncryptionKey(config.credentialEncryptionPreviousKey),
            }
          : undefined,
      }
    : undefined;

  const vault =
    config.oauthEnabled && oauthStore && keyring
      ? new JiraCredentialVault(
          oauthStore,
          keyring,
          config.atlassianClientId && config.atlassianClientSecret
            ? {
                clientId: config.atlassianClientId,
                clientSecret: config.atlassianClientSecret,
              }
            : undefined,
        )
      : undefined;

  const httpServer = createMcpHttpServer({ config, repo, embedder, oauthStore, vault });
  httpServer.listen(config.port, () => {
    process.stdout.write(
      JSON.stringify({
        level: 'info',
        msg: `devflow-mcp-server (http) listening on :${config.port}/mcp`,
        db_mode: config.useInMemoryDb ? 'in_memory' : 'postgres',
        oauth_enabled: Boolean(oauthStore && vault),
      }) + '\n',
    );
  });
}

void startIfMain();
