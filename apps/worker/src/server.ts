import { randomUUID, timingSafeEqual } from 'node:crypto';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import { type AclScope, type IssueLink, type ReadinessReport, createLogger } from '@devflow/shared';
import { z } from 'zod';
import type { WorkerConfig } from './config.js';
import type { JiraPollingScheduler } from './ingest/poller.js';
import { type JiraSyncService, verifyWebhookSignature } from './ingest/syncService.js';
import { type WebhookDeadLetter, WebhookCoalescer } from './ingest/webhookQueue.js';

const CLOSED_STATUSES = new Set(['done', 'closed', 'resolved', 'cancelled', 'canceled']);

function isOpenStatus(status: string | undefined): boolean {
  if (!status) {
    return true;
  }
  return !CLOSED_STATUSES.has(status.trim().toLowerCase());
}

function evaluateReadiness(contract: {
  issue_key: string;
  blockers: IssueLink[];
  missing_fields: string[];
  acceptance_criteria: string[];
}): ReadinessReport {
  const openBlockers = contract.blockers.filter(
    (link) => link.link_type === 'is_blocked_by' && isOpenStatus(link.target_status),
  );
  if (openBlockers.length > 0) {
    return {
      issue_key: contract.issue_key,
      status: 'BLOCKED',
      reasons: openBlockers.map(
        (b) => `Blocked by ${b.target_key} (status: ${b.target_status ?? 'Open'}).`,
      ),
      open_blockers: openBlockers,
      clarification_checklist: openBlockers.map(
        (b) => `Wait for or resolve blocker ${b.target_key} before implementing.`,
      ),
      evaluated_at: new Date().toISOString(),
    };
  }
  const criticalMissing = contract.missing_fields.filter(
    (f) => f === 'summary' || f === 'description' || f === 'acceptance_criteria',
  );
  if (contract.acceptance_criteria.length === 0 || criticalMissing.length > 0) {
    const reasons: string[] = [];
    const checklist: string[] = [];
    if (contract.acceptance_criteria.length === 0) {
      reasons.push('Missing acceptance criteria.');
      checklist.push('Define testable acceptance criteria in Jira before coding.');
    }
    for (const field of criticalMissing) {
      if (field !== 'acceptance_criteria') {
        reasons.push(`Missing required field: ${field}.`);
        checklist.push(`Populate ${field} on ${contract.issue_key}.`);
      }
    }
    return {
      issue_key: contract.issue_key,
      status: 'AMBIGUOUS',
      reasons,
      open_blockers: [],
      clarification_checklist: checklist,
      evaluated_at: new Date().toISOString(),
    };
  }
  return {
    issue_key: contract.issue_key,
    status: 'READY',
    reasons: ['No open blockers and acceptance criteria are present.'],
    open_blockers: [],
    clarification_checklist: [],
    evaluated_at: new Date().toISOString(),
  };
}

const ExecuteActionRequestSchema = z.object({
  issue_key: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/),
  action_type: z.enum(['COMMENT', 'TRANSITION']),
  payload: z.string().min(1),
  human_approved: z.boolean(),
  approved_by: z.string().min(1),
});

const RagQueryBodySchema = z.object({
  question: z.string().min(1),
  issue_key: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]+-\d+$/)
    .optional(),
  top_k: z.number().int().min(1).max(20).optional(),
  min_score: z.number().min(0).max(1).optional(),
});

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    req.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, body: object, requestId: string): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
    'X-Request-Id': requestId,
  });
  res.end(payload);
}

function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice(7).trim();
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expectedToken, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

export interface WorkerServerOptions {
  /**
   * When true, `POST /webhooks/jira` acknowledges with HTTP 202 and processes
   * through `WebhookCoalescer` (burst coalescing per issue_key + retry + DLQ).
   * Defaults to false so synchronous callers/tests receive immediate `syncResult`.
   */
  coalesceWebhooks?: boolean;
  maxWebhookConcurrency?: number;
  maxWebhookAttempts?: number;
  onWebhookDeadLetter?: (entry: WebhookDeadLetter) => Promise<void> | void;
}

export function createWorkerServer(
  config: WorkerConfig,
  syncService: JiraSyncService,
  poller?: JiraPollingScheduler | null,
  options: WorkerServerOptions = {},
) {
  const logger = createLogger({ service: 'devflow-worker', level: config.logLevel });
  const defaultScope: AclScope = {
    allowed_projects: config.defaultAllowedProjects,
    allowed_groups: config.defaultAllowedGroups,
  };
  const webhookQueue = new WebhookCoalescer(
    async (job) => {
      await syncService.handleWebhook(job.rawPayload);
    },
    {
      maxConcurrency: options.maxWebhookConcurrency ?? 2,
      maxAttempts: options.maxWebhookAttempts ?? 3,
      onDeadLetter: async (entry) => {
        logger.error('webhook_dead_letter', {
          issue_key: entry.issue_key,
          event_type: entry.event_type,
          attempts: entry.attempts,
          error: entry.last_error,
        });
        await options.onWebhookDeadLetter?.(entry);
      },
    },
  );

  const server = createServer(async (req, res) => {
    const startedAt = Date.now();
    const requestId =
      typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
        ? req.headers['x-request-id'].trim()
        : randomUUID();
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    const logFinish = (status: number, extra: Record<string, unknown> = {}) => {
      logger.info('http_request', {
        request_id: requestId,
        transport: 'http',
        method,
        path: url.pathname,
        status,
        latency_ms: Date.now() - startedAt,
        ...extra,
      });
    };

    try {
      if (method === 'GET' && url.pathname === '/health') {
        sendJson(
          res,
          200,
          {
            status: 'ok',
            service: 'devflow-worker',
            db_mode: config.useInMemoryDb ? 'in_memory' : 'postgres',
            sync_watermark: syncService.getSyncWatermark(),
            cache: syncService.getCachedCounts(),
            writeback_enabled: config.enableJiraWriteback,
            poller: poller?.getStatus() ?? null,
            webhook_queue: webhookQueue.getStats(),
            embedder: syncService.getEmbedderInfo(),
          },
          requestId,
        );
        logFinish(200);
        return;
      }

      if (method === 'GET' && url.pathname === '/api/overview') {
        const repo = syncService.getRepository();
        const [issues, nodes, edges] = await Promise.all([
          repo.listIssues(defaultScope),
          repo.listMemoryNodes(defaultScope),
          repo.listMemoryEdges(defaultScope),
        ]);
        const chunkHashes = await repo.listChunkContentHashes();
        const watermark = syncService.getSyncWatermark();
        const syncLagSeconds = watermark
          ? Math.max(0, Math.round((Date.now() - Date.parse(watermark)) / 1000))
          : 0;

        sendJson(
          res,
          200,
          {
            mode: 'live',
            sync_lag_seconds: syncLagSeconds,
            indexed_issues: issues.length,
            indexed_chunks: chunkHashes.size,
            active_memory_nodes: nodes.filter((n) => n.superseded_by === null).length,
            stale_memory_edges: edges.filter((e) => e.status === 'STALE_REVIEW').length,
            webhook_health: config.jiraWebhookSecret ? 'HEALTHY' : 'DEGRADED',
            mcp_health: 'HEALTHY',
            last_synced_at: watermark ?? new Date().toISOString(),
            recent_events: issues.slice(0, 5).map((issue) => ({
              id: `issue-${issue.issue_key}`,
              issue_key: issue.issue_key,
              event_type: 'synced',
              status: 'INDEXED',
              detail: `${issue.status} · ${issue.acceptance_criteria.length} AC`,
              timestamp: issue.updated_at,
            })),
          },
          requestId,
        );
        logFinish(200);
        return;
      }

      if (method === 'GET' && url.pathname === '/api/issues') {
        const issues = await syncService.getRepository().listIssues(defaultScope);
        sendJson(
          res,
          200,
          {
            issues: issues.map((issue) => ({
              issue_key: issue.issue_key,
              summary: issue.summary,
              status: issue.status,
              updated_at: issue.updated_at,
            })),
          },
          requestId,
        );
        logFinish(200);
        return;
      }

      if (method === 'GET' && url.pathname.startsWith('/api/issues/')) {
        const issueKey = decodeURIComponent(url.pathname.slice('/api/issues/'.length))
          .trim()
          .toUpperCase();
        const repo = syncService.getRepository();
        const [contract, frontier] = await Promise.all([
          repo.getIssueContract(issueKey, defaultScope),
          repo.getFrontierSummary(issueKey, defaultScope),
        ]);
        if (!contract || !frontier) {
          sendJson(res, 404, { error: `Issue ${issueKey} not found in caller scope.` }, requestId);
          logFinish(404, { issue_key: issueKey });
          return;
        }
        sendJson(
          res,
          200,
          {
            contract,
            readiness: evaluateReadiness(contract),
            frontier,
          },
          requestId,
        );
        logFinish(200, { issue_key: issueKey });
        return;
      }

      if (method === 'POST' && url.pathname === '/api/rag/query') {
        const rawBody = await readRawBody(req);
        const parsed = RagQueryBodySchema.parse(JSON.parse(rawBody.toString('utf8')));
        const [embedding] = await syncService.getEmbedder().embedTexts([parsed.question]);
        if (!embedding) {
          sendJson(res, 500, { error: 'Embedder returned empty vector.' }, requestId);
          logFinish(500);
          return;
        }
        const ragResult = await syncService.getRepository().searchChunks(embedding, defaultScope, {
          top_k: parsed.top_k ?? config.ragTopK,
          min_score: parsed.min_score ?? config.ragMinSimilarity,
          issue_key: parsed.issue_key,
        });
        sendJson(res, 200, ragResult, requestId);
        logFinish(200, { issue_key: parsed.issue_key, rag_status: ragResult.status });
        return;
      }

      if (method === 'GET' && url.pathname === '/api/memory') {
        const repo = syncService.getRepository();
        const [nodes, edges] = await Promise.all([
          repo.listMemoryNodes(defaultScope),
          repo.listMemoryEdges(defaultScope),
        ]);
        sendJson(res, 200, { nodes, edges, proposals: [] }, requestId);
        logFinish(200);
        return;
      }

      if (method === 'POST' && url.pathname === '/webhooks/jira') {
        if (!config.jiraWebhookSecret) {
          sendJson(res, 503, { error: 'JIRA_WEBHOOK_SECRET is not configured.' }, requestId);
          logFinish(503);
          return;
        }
        const rawBody = await readRawBody(req);
        const signatureHeader =
          typeof req.headers['x-hub-signature'] === 'string'
            ? req.headers['x-hub-signature']
            : typeof req.headers['x-hub-signature-256'] === 'string'
              ? req.headers['x-hub-signature-256']
              : undefined;

        if (!verifyWebhookSignature(rawBody, signatureHeader, config.jiraWebhookSecret)) {
          sendJson(res, 401, { error: 'Invalid or missing webhook HMAC signature.' }, requestId);
          logFinish(401, { reason: 'invalid_hmac' });
          return;
        }

        if (options.coalesceWebhooks) {
          let issueKey = 'UNKNOWN';
          let eventType = 'jira:webhook';
          try {
            const preview = JSON.parse(rawBody.toString('utf8')) as {
              webhookEvent?: unknown;
              issue?: { key?: unknown };
            };
            if (typeof preview.issue?.key === 'string') {
              issueKey = preview.issue.key;
            }
            if (typeof preview.webhookEvent === 'string') {
              eventType = preview.webhookEvent;
            }
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON webhook payload.' }, requestId);
            logFinish(400, { reason: 'invalid_json' });
            return;
          }
          const queued = webhookQueue.enqueue(issueKey, eventType, rawBody);
          sendJson(
            res,
            202,
            { accepted: true, queued: true, coalesced: queued.coalesced, issue_key: issueKey },
            requestId,
          );
          logFinish(202, { issue_key: issueKey, coalesced: queued.coalesced });
          return;
        }

        const result = await syncService.handleWebhook(rawBody);
        sendJson(res, 200, result, requestId);
        logFinish(200, {
          issue_key: result.syncResult?.issue_key,
          duplicate: result.duplicate,
        });
        return;
      }

      if (method === 'POST' && url.pathname === '/sync/backfill') {
        if (config.backfillAdminToken) {
          const authHeader =
            typeof req.headers['authorization'] === 'string'
              ? req.headers['authorization']
              : undefined;
          if (!verifyBearerToken(authHeader, config.backfillAdminToken)) {
            sendJson(res, 401, { error: 'Unauthorized backfill request.' }, requestId);
            logFinish(401, { reason: 'invalid_bearer' });
            return;
          }
        }

        const rawBody = await readRawBody(req);
        const body =
          rawBody.length > 0
            ? (JSON.parse(rawBody.toString('utf8')) as {
                project_key?: string;
                updated_since?: string;
              })
            : {};
        const projectKey = body.project_key ?? config.jiraProjectKey;
        if (!projectKey) {
          sendJson(res, 400, { error: 'project_key is required.' }, requestId);
          logFinish(400);
          return;
        }

        const results = await syncService.backfillProject(projectKey, body.updated_since);
        sendJson(
          res,
          200,
          { project_key: projectKey, synced_count: results.length, results },
          requestId,
        );
        logFinish(200, { project_key: projectKey, synced_count: results.length });
        return;
      }

      if (method === 'POST' && url.pathname === '/actions/execute') {
        if (config.backfillAdminToken) {
          const authHeader =
            typeof req.headers['authorization'] === 'string'
              ? req.headers['authorization']
              : undefined;
          if (!verifyBearerToken(authHeader, config.backfillAdminToken)) {
            sendJson(res, 401, { error: 'Unauthorized write-back request.' }, requestId);
            logFinish(401, { reason: 'invalid_bearer' });
            return;
          }
        }

        if (!config.enableJiraWriteback) {
          logger.warn('jira_writeback_denied', {
            request_id: requestId,
            reason: 'writeback_disabled',
          });
          sendJson(
            res,
            403,
            { error: 'Jira write-back is disabled (ENABLE_JIRA_WRITEBACK=false).' },
            requestId,
          );
          logFinish(403, { reason: 'writeback_disabled' });
          return;
        }

        const rawBody = await readRawBody(req);
        const action = ExecuteActionRequestSchema.parse(JSON.parse(rawBody.toString('utf8')));
        if (!action.human_approved) {
          logger.warn('jira_writeback_denied', {
            request_id: requestId,
            issue_key: action.issue_key,
            action_type: action.action_type,
            reason: 'missing_human_approval',
          });
          sendJson(
            res,
            403,
            { error: 'Explicit human_approved=true is required for Jira write-back.' },
            requestId,
          );
          logFinish(403, { issue_key: action.issue_key, reason: 'missing_human_approval' });
          return;
        }

        const jiraClient = syncService.getJiraClient();
        if (!jiraClient) {
          sendJson(res, 503, { error: 'JiraClient is not configured.' }, requestId);
          logFinish(503);
          return;
        }

        const outcome =
          action.action_type === 'COMMENT'
            ? await jiraClient.addComment(action.issue_key, action.payload)
            : await jiraClient.transitionIssue(action.issue_key, action.payload);

        logger.info('jira_writeback_executed', {
          request_id: requestId,
          issue_key: action.issue_key,
          action_type: action.action_type,
          approved_by: action.approved_by,
        });
        sendJson(res, 200, { ok: true, action_type: action.action_type, outcome }, requestId);
        logFinish(200, { issue_key: action.issue_key, action_type: action.action_type });
        return;
      }

      sendJson(res, 404, { error: 'Not found' }, requestId);
      logFinish(404);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Internal server error';
      logger.error('http_request_error', {
        request_id: requestId,
        transport: 'http',
        path: url.pathname,
        status: 500,
        latency_ms: Date.now() - startedAt,
        error: message,
      });
      sendJson(res, 500, { error: message }, requestId);
    }
  });

  return Object.assign(server, {
    drainWebhookQueue: () => webhookQueue.waitForIdle(),
  });
}
