import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryRepository, createRepository } from '../db/index.js';
import {
  DEV_140_BLOCKER,
  DEV_142_READY,
  DEV_143_BLOCKED,
  FIXTURE_TIMESTAMPS,
  FIXTURE_UUIDS,
  FIXTURE_VECTORS,
  SAMPLE_CHUNKS,
} from '../fixtures/index.js';
import type { AclScope } from '../schemas/common.js';
import type { TicketContract } from '../schemas/ticket.js';
import { computeContentHash } from '../utils/hash.js';
import { createDeterministicVector, normalizeVector } from '../utils/vector.js';

const TEAM_A_SCOPE: AclScope = {
  allowed_projects: ['DEV'],
  allowed_groups: ['backend'],
};

const TEAM_B_SCOPE: AclScope = {
  allowed_projects: ['FIN'],
  allowed_groups: ['payments'],
};

describe('Phase 2: InMemoryRepository & createRepository', () => {
  let repo: InMemoryRepository;

  beforeEach(async () => {
    repo = new InMemoryRepository();
    await repo.upsertProject({ project_key: 'DEV', name: 'DevFlow Engineering' });
    await repo.upsertProject({ project_key: 'FIN', name: 'Finance Core' });
    await repo.upsertIssue(DEV_140_BLOCKER);
    await repo.upsertIssue(DEV_142_READY);
    await repo.upsertIssue(DEV_143_BLOCKED);
    await repo.upsertIssueLinks([
      { source_key: 'DEV-143', target_key: 'DEV-140', link_type: 'is_blocked_by' },
      { source_key: 'DEV-142', target_key: 'DEV-143', link_type: 'relates_to' },
    ]);
    await repo.upsertChunks(SAMPLE_CHUNKS);
  });

  it('factory returns InMemoryRepository when useInMemory is true and validates Postgres config', () => {
    const inMem = createRepository({ useInMemory: true });
    expect(inMem).toBeInstanceOf(InMemoryRepository);
    expect(() => createRepository({ useInMemory: false })).toThrow('DATABASE_URL is required');
  });

  it('enforces ACL isolation in vector search even at cosine similarity 1.0', async () => {
    // Query vector is identical to Team B's FIN-201 chunk (cosine similarity = 1.0)
    const teamAResult = await repo.searchChunks(FIXTURE_VECTORS.fin201Desc, TEAM_A_SCOPE, {
      min_score: 0.45,
      top_k: 6,
    });
    expect(teamAResult.status).toBe('INSUFFICIENT_JIRA_CONTEXT');

    // Team B retrieves its own chunk with score 1.0
    const teamBResult = await repo.searchChunks(FIXTURE_VECTORS.fin201Desc, TEAM_B_SCOPE, {
      min_score: 0.45,
      top_k: 6,
    });
    expect(teamBResult.status).toBe('OK');
    if (teamBResult.status === 'OK') {
      expect(teamBResult.chunks).toHaveLength(1);
      expect(teamBResult.chunks[0]?.issue_key).toBe('FIN-201');
      expect(teamBResult.chunks[0]?.score).toBeCloseTo(1.0, 6);
      expect(teamBResult.citations[0]?.label).toBe('[FIN-201 | summary_description | 2026-12-20]');
    }
  });

  it('returns INSUFFICIENT_JIRA_CONTEXT when similarity is below threshold 0.45', async () => {
    // Orthogonal-like low-similarity query vector against all DEV chunks
    const randomVec = createDeterministicVector(999999);
    const result = await repo.searchChunks(randomVec, TEAM_A_SCOPE, {
      min_score: 0.45,
      top_k: 6,
    });
    expect(result.status).toBe('INSUFFICIENT_JIRA_CONTEXT');
    if (result.status === 'INSUFFICIENT_JIRA_CONTEXT') {
      expect(result.checked_scope).toEqual(TEAM_A_SCOPE);
    }

    // Blended vector with cosine similarity ~0.40 against dev142Ac still abstains at 0.45
    const baseVec = FIXTURE_VECTORS.dev142Ac;
    const negOrAlt = createDeterministicVector(777);
    const blended = normalizeVector(
      baseVec.map((v, i) => 0.35 * v + Math.sqrt(1 - 0.35 * 0.35) * (negOrAlt[i] ?? 0)),
    );
    const borderline = await repo.searchChunks(blended, TEAM_A_SCOPE, {
      issue_key: 'DEV-142',
      min_score: 0.45,
      top_k: 6,
    });
    expect(borderline.status).toBe('INSUFFICIENT_JIRA_CONTEXT');
  });

  it('records superseding memory nodes and marks old node and edges SUPERSEDED', async () => {
    const oldNode = await repo.recordMemoryNode({
      id: FIXTURE_UUIDS.memNodeDecision,
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'DECISION',
      summary: 'Parse JSON before checking HMAC.',
      file_refs: ['apps/worker/src/webhook/verify.ts'],
      acl_groups: ['backend'],
      created_at: FIXTURE_TIMESTAMPS.mem1,
    });

    const newNode = await repo.recordMemoryNode({
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'FIX',
      summary: 'Verify HMAC on raw request buffer before JSON parsing.',
      file_refs: ['apps/worker/src/webhook/verify.ts'],
      acl_groups: ['backend'],
      supersedes_id: oldNode.id,
      created_at: FIXTURE_TIMESTAMPS.mem2,
    });

    const refreshedOld = await repo.getMemoryNodeById(oldNode.id);
    expect(refreshedOld?.superseded_by).toBe(newNode.id);

    const oldEdges = await repo.getMemoryEdgesForNode(oldNode.id);
    const oldDecidedIn = oldEdges.find(
      (e) => e.source_id === oldNode.id && e.edge_type === 'DECIDED_IN',
    );
    expect(oldDecidedIn?.status).toBe('SUPERSEDED');

    const supersedesEdge = oldEdges.find(
      (e) =>
        e.source_id === newNode.id && e.target_id === oldNode.id && e.edge_type === 'SUPERSEDES',
    );
    expect(supersedesEdge?.status).toBe('ACTIVE');
  });

  it('flips linked ACTIVE edges to STALE_REVIEW when markMemoryEdgesStaleForIssue is called', async () => {
    const node = await repo.recordMemoryNode({
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'ARCHITECTURE_NOTE',
      summary: 'Single webhook secret active per environment.',
      file_refs: ['apps/worker/src/config.ts'],
      acl_groups: ['backend'],
    });

    const flippedCount = await repo.markMemoryEdgesStaleForIssue('DEV-142');
    expect(flippedCount).toBe(2); // DECIDED_IN + TOUCHES_FILE

    const edges = await repo.getMemoryEdgesForNode(node.id);
    expect(edges.every((e) => e.status === 'STALE_REVIEW')).toBe(true);

    const frontier = await repo.getFrontierSummary('DEV-142', TEAM_A_SCOPE);
    expect(frontier?.memory_node_count).toBe(1);
    expect(frontier?.stale_memory_count).toBe(2);
  });

  it('expands graph neighbors respecting max_depth, edgeTypes, and ACL boundaries', async () => {
    // Add Team B ticket linked directly to DEV-143 to ensure ACL stops cross-team traversal
    const finTicket: TicketContract = {
      issue_key: 'FIN-201',
      project_key: 'FIN',
      epic_key: null,
      status: 'Open',
      priority: 'High',
      summary: 'Secret finance dependency',
      description_clean: 'Restricted',
      acceptance_criteria: [],
      constraints: [],
      blockers: [],
      missing_fields: [],
      content_hash: computeContentHash('FIN-201'),
      updated_at: FIXTURE_TIMESTAMPS.fin201,
      acl_groups: ['payments'],
      untrusted_content_wrapped: true,
    };
    await repo.upsertIssue(finTicket);
    await repo.upsertIssueLinks([
      { source_key: 'DEV-143', target_key: 'FIN-201', link_type: 'relates_to' },
    ]);

    // Depth 1 from DEV-142 reaches DEV-143, NOT DEV-140 and NOT FIN-201
    const depth1 = await repo.expandNeighbors('DEV-142', [], 1, TEAM_A_SCOPE);
    expect(depth1.map((n) => n.neighbor_id)).toEqual(['DEV-143']);

    // Depth 5 is capped at max_depth 2: reaches DEV-143 (d=1) and DEV-140 (d=2), NEVER FIN-201
    const depthCapped = await repo.expandNeighbors('DEV-142', [], 5, TEAM_A_SCOPE);
    const neighborIds = depthCapped.map((n) => n.neighbor_id);
    expect(neighborIds).toContain('DEV-143');
    expect(neighborIds).toContain('DEV-140');
    expect(neighborIds).not.toContain('FIN-201');
    expect(depthCapped.every((n) => n.depth <= 2)).toBe(true);

    // Edge type filter restricts traversal to is_blocked_by only
    const blockedOnly = await repo.expandNeighbors('DEV-143', ['is_blocked_by'], 2, TEAM_A_SCOPE);
    expect(blockedOnly.map((n) => n.neighbor_id)).toEqual(['DEV-140']);
  });

  it('prevents cross-team memory leakage via shared file refs during 2-hop expansion', async () => {
    const sharedFile = 'packages/shared/src/utils/hash.ts';
    const teamANode = await repo.recordMemoryNode({
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'DECISION',
      summary: 'Team A hash note',
      file_refs: [sharedFile],
      acl_groups: ['backend'],
    });
    const teamBNode = await repo.recordMemoryNode({
      issue_key: 'FIN-201',
      project_key: 'FIN',
      kind: 'GOTCHA',
      summary: 'Team B secret hash note',
      file_refs: [sharedFile],
      acl_groups: ['payments'],
    });

    const neighbors = await repo.expandNeighbors(teamANode.id, ['TOUCHES_FILE'], 2, TEAM_A_SCOPE);
    const ids = neighbors.map((n) => n.neighbor_id);
    expect(ids).toContain(sharedFile);
    expect(ids).not.toContain(teamBNode.id);
  });

  it('deduplicates sync events on (issue_key, event_type, event_updated_at)', async () => {
    const event = {
      issue_key: 'DEV-142',
      event_type: 'jira:issue_updated',
      event_updated_at: '2026-12-20T14:30:00.000Z',
      payload_hash: computeContentHash({ key: 'DEV-142', rev: 1 }),
    };

    expect(await repo.recordSyncEventIfNew(event)).toBe(true);
    expect(await repo.recordSyncEventIfNew(event)).toBe(false);
    // Equivalent timestamp in different timezone format deduplicates too
    expect(
      await repo.recordSyncEventIfNew({
        ...event,
        event_updated_at: '2026-12-20T20:00:00.000+05:30',
      }),
    ).toBe(false);
    // Different event timestamp is accepted
    expect(
      await repo.recordSyncEventIfNew({
        ...event,
        event_updated_at: '2026-12-20T14:31:00.000Z',
      }),
    ).toBe(true);
  });

  it('computes ACL-scoped frontier summary with open blocker count', async () => {
    const frontier = await repo.getFrontierSummary('DEV-143', TEAM_A_SCOPE);
    expect(frontier).toEqual({
      issue_key: 'DEV-143',
      blocker_count: 1,
      open_blocker_keys: ['DEV-140'],
      epic_key: 'DEV-100',
      memory_node_count: 0,
      stale_memory_count: 0,
    });

    // Team B cannot read Team A's frontier
    expect(await repo.getFrontierSummary('DEV-143', TEAM_B_SCOPE)).toBeNull();
  });
});
