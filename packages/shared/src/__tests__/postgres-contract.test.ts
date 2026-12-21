import { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PostgresRepository } from '../db/postgresRepository.js';
import { DEV_142_READY, FIXTURE_VECTORS } from '../fixtures/index.js';
import { createLogger, redactValue } from '../utils/logger.js';

interface RecordedQuery {
  text: string;
  values: unknown[];
}

describe('Phase 7: PostgresRepository SQL parameterization & RPC shape', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses parameterized queries and passes ACL predicates to match_jira_chunks and expand_graph_neighbors', async () => {
    const recorded: RecordedQuery[] = [];
    const querySpy = vi.spyOn(Pool.prototype, 'query').mockImplementation((async (
      text: unknown,
      values?: unknown[],
    ) => {
      recorded.push({ text: String(text), values: values ?? [] });
      return { rows: [], rowCount: 0 };
    }) as never);

    const repo = new PostgresRepository('postgresql://postgres:postgres@localhost:5432/devflow');
    const scope = { allowed_projects: ['DEV'], allowed_groups: ['backend'] };

    await repo.searchChunks(FIXTURE_VECTORS.dev142Ac, scope, {
      top_k: 6,
      min_score: 0.45,
      issue_key: 'DEV-142',
    });
    await repo.expandNeighbors('DEV-142', ['is_blocked_by', 'TOUCHES_FILE'], 2, scope);
    await repo.getIssueContract("DEV-142'; DROP TABLE issues;--", scope);
    await repo.markMemoryEdgesStaleForIssue(DEV_142_READY.issue_key);
    await repo.close();

    expect(querySpy).toHaveBeenCalledTimes(4);

    // 1. match_jira_chunks RPC call uses positional parameters only
    const ragCall = recorded[0];
    expect(ragCall?.text).toContain('match_jira_chunks(');
    expect(ragCall?.text).toContain('$1::vector(384)');
    expect(ragCall?.text).toContain('$4::text[]');
    expect(ragCall?.text).toContain('$5::text[]');
    expect(ragCall?.text).not.toContain('DEV-142');
    expect(ragCall?.values[1]).toBe(0.45);
    expect(ragCall?.values[2]).toBe(6);
    expect(ragCall?.values[3]).toEqual(['DEV']);
    expect(ragCall?.values[4]).toEqual(['backend']);
    expect(ragCall?.values[5]).toBe('DEV-142');

    // 2. expand_graph_neighbors RPC call passes edge types, depth, and ACL arrays
    const graphCall = recorded[1];
    expect(graphCall?.text).toContain('expand_graph_neighbors(');
    expect(graphCall?.values).toEqual([
      'DEV-142',
      ['is_blocked_by', 'TOUCHES_FILE'],
      2,
      ['DEV'],
      ['backend'],
    ]);

    // 3. Injection payload stays strictly inside bind params, never interpolated into SQL
    const contractCall = recorded[2];
    expect(contractCall?.text).not.toContain('DROP TABLE');
    expect(contractCall?.text).toContain('project_key = ANY($2::text[])');
    expect(contractCall?.values[0]).toBe("DEV-142'; DROP TABLE issues;--");

    // 4. markMemoryEdgesStaleForIssue targets ACTIVE edges only
    const staleCall = recorded[3];
    expect(staleCall?.text).toContain("SET status = 'STALE_REVIEW'");
    expect(staleCall?.text).toContain("me.status = 'ACTIVE'");
  });

  it('redacts sensitive keys and Bearer tokens in structured JSON logs', () => {
    const lines: string[] = [];
    const logger = createLogger({
      service: 'test-service',
      level: 'info',
      writeFn: (line) => lines.push(line),
    });

    logger.info('auth_check', {
      request_id: 'req-123',
      authorization: 'Bearer super-secret-jwt-token',
      jira_api_token: 'ATATT3xSecret',
      note: 'Caller used Bearer abc123.xyz',
    });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(parsed['authorization']).toBe('[REDACTED]');
    expect(parsed['jira_api_token']).toBe('[REDACTED]');
    expect(parsed['note']).toBe('Caller used Bearer [REDACTED]');
    expect(redactValue({ nested: { webhook_secret: 'xyz' } })).toEqual({
      nested: { webhook_secret: '[REDACTED]' },
    });
  });
});

const liveDbEnabled =
  Boolean(process.env['DATABASE_URL']) && process.env['RUN_LIVE_DB_TESTS'] === '1';

describe.skipIf(!liveDbEnabled)('Phase 7: Live PostgreSQL + pgvector smoke test', () => {
  it('connects to DATABASE_URL and runs an ACL-scoped search', async () => {
    const repo = new PostgresRepository(process.env['DATABASE_URL'] ?? '');
    try {
      const response = await repo.searchChunks(
        FIXTURE_VECTORS.dev142Ac,
        { allowed_projects: ['__SMOKE_NONE__'], allowed_groups: ['__none__'] },
        { min_score: 0.45, top_k: 3 },
      );
      expect(response.status).toBe('INSUFFICIENT_JIRA_CONTEXT');
    } finally {
      await repo.close();
    }
  });
});
