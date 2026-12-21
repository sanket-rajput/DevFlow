import {
  type AclScope,
  DEV_140_BLOCKER,
  DEV_142_READY,
  DEV_143_BLOCKED,
  DEV_144_AMBIGUOUS,
  InMemoryRepository,
  computeContentHash,
} from '@devflow/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDevFlowMcpServer } from '../server.js';
import {
  LocalHashQueryEmbedder,
  type ToolContext,
  handleExpandNeighbors,
  handleListBlockers,
  handleQueryJiraRag,
  handleRecordAgentMemory,
  handleRevealSeed,
  handleVerifyTicketReadiness,
} from '../tools/handlers.js';

const TEAM_A: AclScope = { allowed_projects: ['DEV'], allowed_groups: ['backend'] };

describe('Phase 4: DevFlow MCP Server tools', () => {
  let repo: InMemoryRepository;
  let embedder: LocalHashQueryEmbedder;
  let ctx: ToolContext;

  beforeEach(async () => {
    repo = new InMemoryRepository();
    embedder = new LocalHashQueryEmbedder(384);

    await repo.upsertProject({ project_key: 'DEV', name: 'DevFlow Engineering' });
    await repo.upsertProject({ project_key: 'FIN', name: 'Finance Core' });
    await repo.upsertIssue(DEV_140_BLOCKER);
    await repo.upsertIssue(DEV_142_READY);
    await repo.upsertIssue(DEV_143_BLOCKED);
    await repo.upsertIssue(DEV_144_AMBIGUOUS);
    await repo.upsertIssue({
      issue_key: 'FIN-201',
      project_key: 'FIN',
      epic_key: null,
      status: 'Open',
      priority: 'High',
      summary: 'Confidential ACH payout rule',
      description_clean: 'Restricted payroll reconciliation.',
      acceptance_criteria: ['Match bank ledger'],
      constraints: [],
      blockers: [],
      missing_fields: [],
      content_hash: computeContentHash('FIN-201'),
      updated_at: '2026-12-20T17:00:00.000Z',
      acl_groups: ['payments'],
      untrusted_content_wrapped: true,
    });

    await repo.upsertIssueLinks([
      { source_key: 'DEV-143', target_key: 'DEV-140', link_type: 'is_blocked_by' },
      { source_key: 'DEV-142', target_key: 'DEV-143', link_type: 'relates_to' },
      { source_key: 'DEV-143', target_key: 'FIN-201', link_type: 'relates_to' },
    ]);

    const chunkTexts = [
      'Reject requests missing X-Hub-Signature with HTTP 401 and verify Jira webhook HMAC SHA256 signature with timingSafeEqual.',
      'Confidential ACH payout reconciliation formula for finance settlement batches.',
    ];
    const [devVec, finVec] = await embedder.embedTexts(chunkTexts);
    if (!devVec || !finVec) {
      throw new Error('Failed to generate test embeddings');
    }

    await repo.upsertChunks([
      {
        id: 'chunk-dev-142',
        issue_key: 'DEV-142',
        project_key: 'DEV',
        section: 'acceptance_criteria',
        source_id: 'ac-1',
        content: chunkTexts[0] ?? '',
        content_hash: computeContentHash(chunkTexts[0] ?? ''),
        acl_groups: ['backend'],
        updated_at: DEV_142_READY.updated_at,
        embedding: devVec,
      },
      {
        id: 'chunk-fin-201',
        issue_key: 'FIN-201',
        project_key: 'FIN',
        section: 'summary_description',
        source_id: 'desc-1',
        content: chunkTexts[1] ?? '',
        content_hash: computeContentHash(chunkTexts[1] ?? ''),
        acl_groups: ['payments'],
        updated_at: '2026-12-20T17:00:00.000Z',
        embedding: finVec,
      },
    ]);

    ctx = {
      repo,
      embedder,
      scope: TEAM_A,
      defaultMinScore: 0.45,
      defaultTopK: 6,
      maxContextChars: 4000,
    };
  });

  it('instantiates McpServer v2 with all 6 tools cleanly', () => {
    const server = createDevFlowMcpServer(ctx);
    expect(server).toBeDefined();
  });

  it('reveal_seed and verify_ticket_readiness distinguish READY, BLOCKED, and AMBIGUOUS', async () => {
    const seed142 = await handleRevealSeed(ctx, { issue_key: 'DEV-142' });
    expect(seed142.contract.issue_key).toBe('DEV-142');
    expect(seed142.frontier.blocker_count).toBe(0);

    const ready = await handleVerifyTicketReadiness(ctx, { issue_key: 'DEV-142' });
    expect(ready.status).toBe('READY');

    const blocked = await handleVerifyTicketReadiness(ctx, { issue_key: 'DEV-143' });
    expect(blocked.status).toBe('BLOCKED');
    expect(blocked.open_blockers[0]?.target_key).toBe('DEV-140');

    const ambiguous = await handleVerifyTicketReadiness(ctx, { issue_key: 'DEV-144' });
    expect(ambiguous.status).toBe('AMBIGUOUS');
    expect(ambiguous.clarification_checklist.length).toBeGreaterThan(0);

    const blockers = await handleListBlockers(ctx, { issue_key: 'DEV-143' });
    expect(blockers.is_blocked).toBe(true);
    expect(blockers.open_count).toBe(1);
    expect(blockers.blockers[0]?.target_key).toBe('DEV-140');
  });

  it('query_jira_rag returns grounded citations and abstains below threshold or across ACLs', async () => {
    const grounded = await handleQueryJiraRag(ctx, {
      question:
        'How should Jira webhook HMAC SHA256 signature verification reject missing headers?',
      issue_key: 'DEV-142',
    });
    expect(grounded.status).toBe('OK');
    if (grounded.status === 'OK') {
      expect(grounded.chunks[0]?.issue_key).toBe('DEV-142');
      expect(grounded.citations[0]?.label).toBe('[DEV-142 | acceptance_criteria | 2026-12-20]');
    }

    const unrelated = await handleQueryJiraRag(ctx, {
      question: 'How do we configure Kubernetes ingress TLS certificates with cert-manager?',
    });
    expect(unrelated.status).toBe('INSUFFICIENT_JIRA_CONTEXT');

    const crossTeam = await handleQueryJiraRag(ctx, {
      question: 'Confidential ACH payout reconciliation formula',
      project_key: 'FIN',
    });
    expect(crossTeam.status).toBe('INSUFFICIENT_JIRA_CONTEXT');
  });

  it('expand_neighbors enforces depth cap and cross-team ACL denial', async () => {
    const expanded = await handleExpandNeighbors(ctx, {
      node_id: 'DEV-142',
      max_depth: 2,
    });
    const ids = expanded.neighbors.map((n) => n.neighbor_id);
    expect(ids).toContain('DEV-143');
    expect(ids).toContain('DEV-140');
    expect(ids).not.toContain('FIN-201');
    expect(expanded.neighbors.every((n) => n.depth <= 2)).toBe(true);
  });

  it('record_agent_memory supports supersedes_id and blocks jira_authoritative writes', async () => {
    const authoritative = await repo.recordMemoryNode({
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'ARCHITECTURE_NOTE',
      summary: 'Authoritative Jira security decision.',
      source_tier: 'jira_authoritative',
      acl_groups: ['backend'],
    });

    await expect(
      handleRecordAgentMemory(ctx, {
        issue_key: 'DEV-142',
        project_key: 'DEV',
        kind: 'DECISION',
        summary: 'Try spoofing authoritative tier',
        source_tier: 'jira_authoritative',
      }),
    ).rejects.toThrow('Permission denied');

    await expect(
      handleRecordAgentMemory(ctx, {
        issue_key: 'DEV-142',
        project_key: 'DEV',
        kind: 'FIX',
        summary: 'Try overwriting authoritative node',
        supersedes_id: authoritative.id,
      }),
    ).rejects.toThrow('jira_authoritative');

    const v1 = await handleRecordAgentMemory(ctx, {
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'DECISION',
      summary: 'Use raw string body for HMAC.',
      file_refs: ['apps/worker/src/server.ts'],
    });
    const v2 = await handleRecordAgentMemory(ctx, {
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'FIX',
      summary: 'Use raw Buffer bytes for HMAC before UTF-8 decoding.',
      file_refs: ['apps/worker/src/server.ts'],
      supersedes_id: v1.node.id,
    });

    const refreshed = await repo.getMemoryNodeById(v1.node.id);
    expect(refreshed?.superseded_by).toBe(v2.node.id);
    expect(v2.source_tier_enforced).toBe('agent_verified');
  });
});
