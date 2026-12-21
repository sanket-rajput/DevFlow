import {
  type AclScope,
  DEV_140_BLOCKER,
  DEV_142_READY,
  DEV_143_BLOCKED,
  InMemoryRepository,
  computeContentHash,
} from '@devflow/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  LocalHashQueryEmbedder,
  type ToolContext,
  handleExpandNeighbors,
  handleQueryJiraRag,
  handleRecordAgentMemory,
  handleRevealSeed,
} from '../tools/handlers.js';

const TEAM_A: AclScope = { allowed_projects: ['DEV'], allowed_groups: ['backend'] };
const TEAM_B: AclScope = { allowed_projects: ['FIN'], allowed_groups: ['payments'] };

describe('Phase 7: Cross-team ACL regression suite', () => {
  let repo: InMemoryRepository;
  let embedder: LocalHashQueryEmbedder;
  let teamACtx: ToolContext;
  let teamBCtx: ToolContext;
  const sharedFile = 'packages/shared/src/utils/hash.ts';

  beforeEach(async () => {
    repo = new InMemoryRepository();
    embedder = new LocalHashQueryEmbedder(384);

    await repo.upsertProject({ project_key: 'DEV', name: 'Engineering' });
    await repo.upsertProject({ project_key: 'FIN', name: 'Finance' });
    await repo.upsertIssue(DEV_140_BLOCKER);
    await repo.upsertIssue(DEV_142_READY);
    await repo.upsertIssue(DEV_143_BLOCKED);
    await repo.upsertIssue({
      issue_key: 'FIN-300',
      project_key: 'FIN',
      epic_key: null,
      status: 'In Progress',
      priority: 'Critical',
      summary: 'Payroll bank routing encryption key rollover',
      description_clean: 'Restricted treasury signing procedure.',
      acceptance_criteria: ['Rotate HSM key quarterly'],
      constraints: [],
      blockers: [],
      missing_fields: [],
      content_hash: computeContentHash('FIN-300'),
      updated_at: '2026-12-20T18:00:00.000Z',
      acl_groups: ['payments'],
      untrusted_content_wrapped: true,
    });

    await repo.upsertIssueLinks([
      { source_key: 'DEV-143', target_key: 'DEV-140', link_type: 'is_blocked_by' },
      { source_key: 'DEV-143', target_key: 'FIN-300', link_type: 'relates_to' },
    ]);

    const [devVec, finVec] = await embedder.embedTexts([
      'Reject missing X-Hub-Signature header with HTTP 401',
      'Payroll bank routing encryption key rollover HSM quarterly',
    ]);
    if (!devVec || !finVec) {
      throw new Error('Embedder failed');
    }

    await repo.upsertChunks([
      {
        id: 'acl-dev-142',
        issue_key: 'DEV-142',
        project_key: 'DEV',
        section: 'acceptance_criteria',
        source_id: 'ac-1',
        content: 'Reject missing X-Hub-Signature header with HTTP 401',
        content_hash: computeContentHash('acl-dev-142'),
        acl_groups: ['backend'],
        updated_at: DEV_142_READY.updated_at,
        embedding: devVec,
      },
      {
        id: 'acl-fin-300',
        issue_key: 'FIN-300',
        project_key: 'FIN',
        section: 'summary_description',
        source_id: 'desc-1',
        content: 'Payroll bank routing encryption key rollover HSM quarterly',
        content_hash: computeContentHash('acl-fin-300'),
        acl_groups: ['payments'],
        updated_at: '2026-12-20T18:00:00.000Z',
        embedding: finVec,
      },
    ]);

    teamACtx = {
      repo,
      embedder,
      scope: TEAM_A,
      defaultMinScore: 0.45,
      defaultTopK: 6,
      maxContextChars: 4000,
    };
    teamBCtx = {
      repo,
      embedder,
      scope: TEAM_B,
      defaultMinScore: 0.45,
      defaultTopK: 6,
      maxContextChars: 4000,
    };
  });

  it('denies reveal_seed across team boundaries', async () => {
    await expect(handleRevealSeed(teamACtx, { issue_key: 'FIN-300' })).rejects.toThrow(
      'outside caller ACL scope',
    );
    await expect(handleRevealSeed(teamBCtx, { issue_key: 'DEV-142' })).rejects.toThrow(
      'outside caller ACL scope',
    );
  });

  it('denies query_jira_rag across team boundaries even on exact text matches', async () => {
    const teamAOnFin = await handleQueryJiraRag(teamACtx, {
      question: 'Payroll bank routing encryption key rollover HSM quarterly',
    });
    expect(teamAOnFin.status).toBe('INSUFFICIENT_JIRA_CONTEXT');

    const teamBOnDev = await handleQueryJiraRag(teamBCtx, {
      question: 'Reject missing X-Hub-Signature header with HTTP 401',
    });
    expect(teamBOnDev.status).toBe('INSUFFICIENT_JIRA_CONTEXT');
  });

  it('denies cross-team expand_neighbors including TOUCHES_FILE shared-file pivot', async () => {
    const devMem = await handleRecordAgentMemory(teamACtx, {
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'DECISION',
      summary: 'Team A note on hash utility',
      file_refs: [sharedFile],
    });
    const finMem = await handleRecordAgentMemory(teamBCtx, {
      issue_key: 'FIN-300',
      project_key: 'FIN',
      kind: 'GOTCHA',
      summary: 'Team B confidential note on hash utility',
      file_refs: [sharedFile],
    });

    const teamANeighbors = await handleExpandNeighbors(teamACtx, {
      node_id: devMem.node.id,
      max_depth: 2,
    });
    const aIds = teamANeighbors.neighbors.map((n) => n.neighbor_id);
    expect(aIds).toContain(sharedFile);
    expect(aIds).not.toContain(finMem.node.id);
    expect(aIds).not.toContain('FIN-300');

    const teamAFromIssue = await handleExpandNeighbors(teamACtx, {
      node_id: 'DEV-143',
      max_depth: 2,
    });
    expect(teamAFromIssue.neighbors.map((n) => n.neighbor_id)).not.toContain('FIN-300');
  });
});
