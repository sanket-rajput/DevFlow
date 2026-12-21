import { fileURLToPath } from 'node:url';
import { createLogger, createRepository } from '@devflow/shared';
import { loadWorkerConfig } from './config.js';
import { DeterministicHashEmbedder, TransformersEmbedder } from './ingest/embedder.js';
import { JiraClient } from './ingest/jiraClient.js';
import { JiraPollingScheduler } from './ingest/poller.js';
import { JiraSyncService } from './ingest/syncService.js';
import { createWorkerServer } from './server.js';

export const WORKER_NAME = 'devflow-ingestion-worker';
export const WORKER_VERSION = '0.1.0';

export * from './config.js';
export * from './ingest/sanitizer.js';
export * from './ingest/chunker.js';
export * from './ingest/embedder.js';
export * from './ingest/jiraClient.js';
export * from './ingest/syncService.js';
export * from './ingest/poller.js';
export * from './server.js';

async function startIfMain(): Promise<void> {
  const isMain = process.argv[1] === fileURLToPath(import.meta.url);
  if (!isMain) {
    return;
  }

  const config = loadWorkerConfig();
  const logger = createLogger({ service: WORKER_NAME, level: config.logLevel });
  const repo = createRepository({
    databaseUrl: config.databaseUrl,
    useInMemory: config.useInMemoryDb,
  });
  const embedder = config.useDeterministicEmbedder
    ? new DeterministicHashEmbedder(config.embeddingDim)
    : new TransformersEmbedder(config.embeddingModel, config.embeddingDim);

  const jiraClient =
    config.jiraBaseUrl && config.jiraEmail && config.jiraApiToken
      ? new JiraClient({
          baseUrl: config.jiraBaseUrl,
          email: config.jiraEmail,
          apiToken: config.jiraApiToken,
        })
      : null;

  const syncService = new JiraSyncService({ repo, embedder, jiraClient });
  const hydrated = await syncService.hydrateCaches();
  logger.info('cache_hydrated', {
    issues: hydrated.issues,
    chunks: hydrated.chunks,
    db_mode: config.useInMemoryDb ? 'in_memory' : 'postgres',
  });

  const poller = new JiraPollingScheduler({
    syncService,
    projects: config.jiraProjects,
    intervalMs: config.jiraPollIntervalMs,
    logger,
  });
  poller.start();

  const server = createWorkerServer(config, syncService, poller);
  const shutdown = () => {
    poller.stop();
    server.close(() => {
      void repo.close();
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  server.listen(config.port, () => {
    logger.info('worker_listening', {
      port: config.port,
      db_mode: config.useInMemoryDb ? 'in_memory' : 'postgres',
      embedder: embedder.modelName,
      writeback_enabled: config.enableJiraWriteback,
      poller_enabled: poller.isEnabled(),
    });
  });
}

void startIfMain();
