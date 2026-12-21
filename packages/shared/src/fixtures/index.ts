import type { MemoryEdge, MemoryNode } from '../schemas/memory.js';
import type { RagChunk } from '../schemas/rag.js';
import type { IssueLink, TicketContract } from '../schemas/ticket.js';
import { computeContentHash } from '../utils/hash.js';
import { wrapUntrustedJiraText } from '../utils/sanitize.js';
import { createDeterministicVector } from '../utils/vector.js';

export interface RagChunkFixture extends RagChunk {
  embedding: number[];
}

export const FIXTURE_TIMESTAMPS = {
  dev140: '2026-12-18T10:00:00.000Z',
  dev142: '2026-12-20T14:30:00.000Z',
  dev143: '2026-12-20T15:15:00.000Z',
  dev144: '2026-12-20T16:00:00.000Z',
  fin201: '2026-12-20T17:00:00.000Z',
  mem1: '2026-12-19T09:00:00.000Z',
  mem2: '2026-12-20T12:00:00.000Z',
} as const;

export const FIXTURE_UUIDS = {
  memNodeDecision: '11111111-1111-4111-8111-111111111101',
  memNodeGotcha: '11111111-1111-4111-8111-111111111102',
  memEdgeActive: '22222222-2222-4222-8222-222222222201',
  memEdgeStale: '22222222-2222-4222-8222-222222222202',
  chunkDev142Ac: '33333333-3333-4333-8333-333333333301',
  chunkDev142Desc: '33333333-3333-4333-8333-333333333302',
  chunkDev143Desc: '33333333-3333-4333-8333-333333333303',
  chunkFin201Desc: '33333333-3333-4333-8333-333333333304',
} as const;

export const FIXTURE_VECTORS = {
  dev142Ac: createDeterministicVector(101),
  dev142Desc: createDeterministicVector(202),
  dev143Desc: createDeterministicVector(303),
  fin201Desc: createDeterministicVector(404),
} as const;

export const DEV_140_BLOCKER: TicketContract = (() => {
  const base = {
    issue_key: 'DEV-140',
    project_key: 'DEV',
    epic_key: 'DEV-100',
    status: 'In Progress',
    priority: 'High',
    summary: 'Provision webhook signing secret rotation endpoint',
    description_clean: wrapUntrustedJiraText(
      'Implement rotation endpoint so dependent webhook verification tasks can read dual active secrets.',
    ),
    acceptance_criteria: [
      'Endpoint accepts admin JWT and issues new secret with 24h overlap window.',
    ],
    constraints: ['Never log raw secret values.'],
    blockers: [] as IssueLink[],
    missing_fields: [] as string[],
    updated_at: FIXTURE_TIMESTAMPS.dev140,
    acl_groups: ['backend'],
    untrusted_content_wrapped: true,
  };
  return { ...base, content_hash: computeContentHash(base) };
})();

export const DEV_142_READY: TicketContract = (() => {
  const base = {
    issue_key: 'DEV-142',
    project_key: 'DEV',
    epic_key: 'DEV-100',
    status: 'Ready for Dev',
    priority: 'High',
    summary: 'Add HMAC-SHA256 verification for Jira webhooks',
    description_clean: wrapUntrustedJiraText(
      'Verify X-Hub-Signature header on incoming Jira Cloud webhooks using constant-time comparison before enqueuing sync events.',
    ),
    acceptance_criteria: [
      'Reject requests missing X-Hub-Signature with HTTP 401.',
      'Use crypto.timingSafeEqual to compare HMAC-SHA256 digests.',
      'Deduplicate identical (issue_key, event_type, event_updated_at) deliveries.',
    ],
    constraints: [
      'Use Node.js built-in node:crypto with zero external crypto packages.',
      'Return HTTP 200 within 200ms after enqueueing.',
    ],
    blockers: [] as IssueLink[],
    missing_fields: [] as string[],
    updated_at: FIXTURE_TIMESTAMPS.dev142,
    acl_groups: ['backend'],
    untrusted_content_wrapped: true,
  };
  return { ...base, content_hash: computeContentHash(base) };
})();

export const DEV_143_BLOCKED: TicketContract = (() => {
  const blockers: IssueLink[] = [
    {
      source_key: 'DEV-143',
      target_key: 'DEV-140',
      link_type: 'is_blocked_by',
      target_status: 'In Progress',
    },
  ];
  const base = {
    issue_key: 'DEV-143',
    project_key: 'DEV',
    epic_key: 'DEV-100',
    status: 'Blocked',
    priority: 'Medium',
    summary: 'Support dual-key webhook verification during secret rotation',
    description_clean: wrapUntrustedJiraText(
      'Accept signatures signed by either primary or previous webhook secret during the 24-hour rotation overlap window.',
    ),
    acceptance_criteria: [
      'Verify incoming payload against both active and previous secret versions.',
    ],
    constraints: ['Depends on rotation endpoint schema from DEV-140.'],
    blockers,
    missing_fields: [] as string[],
    updated_at: FIXTURE_TIMESTAMPS.dev143,
    acl_groups: ['backend'],
    untrusted_content_wrapped: true,
  };
  return { ...base, content_hash: computeContentHash(base) };
})();

export const DEV_144_AMBIGUOUS: TicketContract = (() => {
  const base = {
    issue_key: 'DEV-144',
    project_key: 'DEV',
    epic_key: null,
    status: 'To Do',
    priority: 'Low',
    summary: 'Improve RAG relevance ranking',
    description_clean: wrapUntrustedJiraText('Make search results better for users.'),
    acceptance_criteria: [] as string[],
    constraints: [] as string[],
    blockers: [] as IssueLink[],
    missing_fields: ['acceptance_criteria', 'epic_key'],
    updated_at: FIXTURE_TIMESTAMPS.dev144,
    acl_groups: ['backend'],
    untrusted_content_wrapped: true,
  };
  return { ...base, content_hash: computeContentHash(base) };
})();

export const SAMPLE_TICKETS: TicketContract[] = [
  DEV_140_BLOCKER,
  DEV_142_READY,
  DEV_143_BLOCKED,
  DEV_144_AMBIGUOUS,
];

export const SAMPLE_CHUNKS: RagChunkFixture[] = [
  {
    id: FIXTURE_UUIDS.chunkDev142Ac,
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'acceptance_criteria',
    source_id: 'ac-1',
    content:
      'Reject requests missing X-Hub-Signature with HTTP 401 and verify via timingSafeEqual.',
    content_hash: computeContentHash(
      'Reject requests missing X-Hub-Signature with HTTP 401 and verify via timingSafeEqual.',
    ),
    acl_groups: ['backend'],
    updated_at: FIXTURE_TIMESTAMPS.dev142,
    embedding: [...FIXTURE_VECTORS.dev142Ac],
  },
  {
    id: FIXTURE_UUIDS.chunkDev142Desc,
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'summary_description',
    source_id: 'desc-1',
    content: 'Add HMAC-SHA256 verification for Jira Cloud webhooks before enqueuing sync events.',
    content_hash: computeContentHash(
      'Add HMAC-SHA256 verification for Jira Cloud webhooks before enqueuing sync events.',
    ),
    acl_groups: ['backend'],
    updated_at: FIXTURE_TIMESTAMPS.dev142,
    embedding: [...FIXTURE_VECTORS.dev142Desc],
  },
  {
    id: FIXTURE_UUIDS.chunkDev143Desc,
    issue_key: 'DEV-143',
    project_key: 'DEV',
    section: 'summary_description',
    source_id: 'desc-1',
    content: 'Support dual-key webhook verification during the 24-hour secret rotation window.',
    content_hash: computeContentHash(
      'Support dual-key webhook verification during the 24-hour secret rotation window.',
    ),
    acl_groups: ['backend'],
    updated_at: FIXTURE_TIMESTAMPS.dev143,
    embedding: [...FIXTURE_VECTORS.dev143Desc],
  },
  {
    id: FIXTURE_UUIDS.chunkFin201Desc,
    issue_key: 'FIN-201',
    project_key: 'FIN',
    section: 'summary_description',
    source_id: 'desc-1',
    content: 'Confidential settlement reconciliation formula for ACH payout batches.',
    content_hash: computeContentHash(
      'Confidential settlement reconciliation formula for ACH payout batches.',
    ),
    acl_groups: ['payments'],
    updated_at: FIXTURE_TIMESTAMPS.fin201,
    embedding: [...FIXTURE_VECTORS.fin201Desc],
  },
];

export const SAMPLE_MEMORY_NODES: MemoryNode[] = [
  {
    id: FIXTURE_UUIDS.memNodeDecision,
    issue_key: 'DEV-142',
    project_key: 'DEV',
    kind: 'DECISION',
    summary: 'Verify raw request body buffer before JSON parsing for HMAC calculation.',
    file_refs: ['apps/worker/src/webhook/verifySignature.ts'],
    source_tier: 'agent_verified',
    acl_groups: ['backend'],
    created_at: FIXTURE_TIMESTAMPS.mem1,
    superseded_by: null,
  },
  {
    id: FIXTURE_UUIDS.memNodeGotcha,
    issue_key: 'DEV-143',
    project_key: 'DEV',
    kind: 'GOTCHA',
    summary: 'Jira Cloud sends lowercase hex prefixed with sha256= in X-Hub-Signature.',
    file_refs: ['apps/worker/src/webhook/verifySignature.ts'],
    source_tier: 'jira_authoritative',
    acl_groups: ['backend'],
    created_at: FIXTURE_TIMESTAMPS.mem2,
    superseded_by: null,
  },
];

export const SAMPLE_MEMORY_EDGES: MemoryEdge[] = [
  {
    id: FIXTURE_UUIDS.memEdgeActive,
    source_id: FIXTURE_UUIDS.memNodeDecision,
    target_id: 'DEV-142',
    edge_type: 'DECIDED_IN',
    status: 'ACTIVE',
    created_at: FIXTURE_TIMESTAMPS.mem1,
    updated_at: FIXTURE_TIMESTAMPS.mem1,
  },
  {
    id: FIXTURE_UUIDS.memEdgeStale,
    source_id: FIXTURE_UUIDS.memNodeGotcha,
    target_id: 'DEV-143',
    edge_type: 'DECIDED_IN',
    status: 'STALE_REVIEW',
    created_at: FIXTURE_TIMESTAMPS.mem2,
    updated_at: FIXTURE_TIMESTAMPS.mem2,
  },
];
