import { fileURLToPath } from 'node:url';
import { createLogger, createRepository } from '@devflow/shared';
import { Pool } from 'pg';
import { loadWorkerConfig } from './config.js';
import { DeterministicHashEmbedder, TransformersEmbedder } from './ingest/embedder.js';
import { JiraClient } from './ingest/jiraClient.js';
import { JiraPollingScheduler } from './ingest/poller.js';
import { JiraSyncService } from './ingest/syncService.js';
import type { WebhookDeadLetter } from './ingest/webhookQueue.js';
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
export * from './ingest/webhookQueue.js';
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
  const dlqPool =
    !config.useInMemoryDb && config.databaseUrl
      ? new Pool({ connectionString: config.databaseUrl, max: 2 })
      : null;

  const persistDeadLetter = async (entry: WebhookDeadLetter): Promise<void> => {
    if (!dlqPool) {
      logger.warn('webhook_dead_letter_in_memory', {
        issue_key: entry.issue_key,
        event_type: entry.event_type,
        attempts: entry.attempts,
      });
      return;
    }
    try {
      await dlqPool.query(
        `
        INSERT INTO webhook_dead_letters (issue_key, event_type, payload_hash, attempts, last_error)
        VALUES ($1, $2, $3, $4, $5)
        `,
        [entry.issue_key, entry.event_type, entry.payload_hash, entry.attempts, entry.last_error],
      );
    } catch (err) {
      logger.error('webhook_dead_letter_persist_failed', {
        issue_key: entry.issue_key,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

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

  const server = createWorkerServer(config, syncService, poller, {
    coalesceWebhooks: config.webhookCoalesceEnabled,
    onWebhookDeadLetter: persistDeadLetter,
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info('worker_shutdown_started', { signal });
    poller.stop();
    server.close(() => {
      void (async () => {
        try {
          await server.drainWebhookQueue();
          await Promise.all([repo.close(), dlqPool?.end() ?? Promise.resolve()]);
          logger.info('worker_shutdown_complete', { signal });
        } catch (err) {
          logger.error('worker_shutdown_error', {
            signal,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })();
    });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  server.listen(config.port, () => {
    logger.info('worker_listening', {
      port: config.port,
      db_mode: config.useInMemoryDb ? 'in_memory' : 'postgres',
      embedder: embedder.modelName,
      writeback_enabled: config.enableJiraWriteback,
      webhook_coalesce_enabled: config.webhookCoalesceEnabled,
      poller_enabled: poller.isEnabled(),
    });
  });
}

void startIfMain();
