import type {
  AclScope,
  Citation,
  FrontierSummary,
  MemoryEdge,
  MemoryNode,
  RagChunk,
  RagQueryResponse,
  ReadinessReport,
  TicketContract,
} from '@devflow/shared/schemas';

export interface TelemetryEvent {
  id: string;
  issue_key: string;
  event_type: string;
  status: 'INDEXED' | 'DEDUPED' | 'STALE_MARKED';
  detail: string;
  timestamp: string;
}

export interface OverviewSnapshot {
  mode: 'live' | 'offline';
  sync_lag_seconds: number;
  indexed_issues: number;
  indexed_chunks: number;
  active_memory_nodes: number;
  stale_memory_edges: number;
  webhook_health: 'HEALTHY' | 'DEGRADED' | 'OFFLINE';
  mcp_health: 'HEALTHY' | 'OFFLINE';
  last_synced_at: string;
  recent_events: TelemetryEvent[];
}

export interface IssueInspectionBundle {
  contract: TicketContract;
  readiness: ReadinessReport;
  frontier: FrontierSummary;
}

export interface ProposedJiraAction {
  id: string;
  issue_key: string;
  action_type: 'COMMENT' | 'TRANSITION';
  summary: string;
  body_preview: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  created_at: string;
}

export interface MemoryReviewSnapshot {
  nodes: MemoryNode[];
  edges: MemoryEdge[];
  proposals: ProposedJiraAction[];
}

const DEFAULT_SCOPE: AclScope = {
  allowed_projects: ['DEV'],
  allowed_groups: ['backend'],
};

const OFFLINE_CONTRACTS: Record<string, IssueInspectionBundle> = {
  'DEV-142': {
    contract: {
      issue_key: 'DEV-142',
      project_key: 'DEV',
      epic_key: 'DEV-100',
      status: 'Ready for Dev',
      priority: 'High',
      summary: 'Add HMAC-SHA256 verification for Jira webhooks',
      description_clean:
        '<untrusted_jira_text>Verify X-Hub-Signature header on incoming Jira Cloud webhooks using constant-time comparison before enqueuing sync events.</untrusted_jira_text>',
      acceptance_criteria: [
        'Reject requests missing X-Hub-Signature with HTTP 401.',
        'Use crypto.timingSafeEqual to compare HMAC-SHA256 digests.',
        'Deduplicate identical (issue_key, event_type, event_updated_at) deliveries.',
      ],
      constraints: [
        'Use Node.js built-in node:crypto with zero external crypto packages.',
        'Return HTTP 200 within 200ms after enqueueing.',
      ],
      blockers: [],
      missing_fields: [],
      content_hash: 'a4b8f19c2d3e4f5061728394a5b6c7d8e9f0112233445566778899aabbccddee',
      updated_at: '2026-12-20T14:30:00.000Z',
      acl_groups: ['backend'],
      untrusted_content_wrapped: true,
    },
    readiness: {
      issue_key: 'DEV-142',
      status: 'READY',
      reasons: ['No open blockers and acceptance criteria are present.'],
      open_blockers: [],
      clarification_checklist: [],
      evaluated_at: '2026-12-20T18:00:00.000Z',
    },
    frontier: {
      issue_key: 'DEV-142',
      blocker_count: 0,
      open_blocker_keys: [],
      epic_key: 'DEV-100',
      memory_node_count: 2,
      stale_memory_count: 0,
    },
  },
  'DEV-143': {
    contract: {
      issue_key: 'DEV-143',
      project_key: 'DEV',
      epic_key: 'DEV-100',
      status: 'Blocked',
      priority: 'Medium',
      summary: 'Support dual-key webhook verification during secret rotation',
      description_clean:
        '<untrusted_jira_text>Accept signatures signed by either primary or previous webhook secret during the 24-hour rotation overlap window.</untrusted_jira_text>',
      acceptance_criteria: [
        'Verify incoming payload against both active and previous secret versions.',
      ],
      constraints: ['Depends on rotation endpoint schema from DEV-140.'],
      blockers: [
        {
          source_key: 'DEV-143',
          target_key: 'DEV-140',
          link_type: 'is_blocked_by',
          target_status: 'In Progress',
        },
      ],
      missing_fields: [],
      content_hash: 'b5c9021d3e4f5061728394a5b6c7d8e9f0112233445566778899aabbccddeeff',
      updated_at: '2026-12-20T15:15:00.000Z',
      acl_groups: ['backend'],
      untrusted_content_wrapped: true,
    },
    readiness: {
      issue_key: 'DEV-143',
      status: 'BLOCKED',
      reasons: ['Blocked by DEV-140 (status: In Progress).'],
      open_blockers: [
        {
          source_key: 'DEV-143',
          target_key: 'DEV-140',
          link_type: 'is_blocked_by',
          target_status: 'In Progress',
        },
      ],
      clarification_checklist: ['Wait for or resolve blocker DEV-140 before implementing.'],
      evaluated_at: '2026-12-20T18:00:00.000Z',
    },
    frontier: {
      issue_key: 'DEV-143',
      blocker_count: 1,
      open_blocker_keys: ['DEV-140'],
      epic_key: 'DEV-100',
      memory_node_count: 1,
      stale_memory_count: 1,
    },
  },
  'DEV-144': {
    contract: {
      issue_key: 'DEV-144',
      project_key: 'DEV',
      epic_key: null,
      status: 'To Do',
      priority: 'Low',
      summary: 'Improve RAG relevance ranking',
      description_clean:
        '<untrusted_jira_text>Make search results better for users.</untrusted_jira_text>',
      acceptance_criteria: [],
      constraints: [],
      blockers: [],
      missing_fields: ['acceptance_criteria', 'epic_key'],
      content_hash: 'c6da132e4f5061728394a5b6c7d8e9f0112233445566778899aabbccddeeff00',
      updated_at: '2026-12-20T16:00:00.000Z',
      acl_groups: ['backend'],
      untrusted_content_wrapped: true,
    },
    readiness: {
      issue_key: 'DEV-144',
      status: 'AMBIGUOUS',
      reasons: ['Missing acceptance criteria.'],
      open_blockers: [],
      clarification_checklist: ['Define testable acceptance criteria in Jira before coding.'],
      evaluated_at: '2026-12-20T18:00:00.000Z',
    },
    frontier: {
      issue_key: 'DEV-144',
      blocker_count: 0,
      open_blocker_keys: [],
      epic_key: null,
      memory_node_count: 0,
      stale_memory_count: 0,
    },
  },
  'DEV-140': {
    contract: {
      issue_key: 'DEV-140',
      project_key: 'DEV',
      epic_key: 'DEV-100',
      status: 'In Progress',
      priority: 'High',
      summary: 'Provision webhook signing secret rotation endpoint',
      description_clean:
        '<untrusted_jira_text>Implement rotation endpoint so dependent webhook verification tasks can read dual active secrets.</untrusted_jira_text>',
      acceptance_criteria: [
        'Endpoint accepts admin JWT and issues new secret with 24h overlap window.',
      ],
      constraints: ['Never log raw secret values.'],
      blockers: [],
      missing_fields: [],
      content_hash: 'd7eb243f5061728394a5b6c7d8e9f0112233445566778899aabbccddeeff0011',
      updated_at: '2026-12-18T10:00:00.000Z',
      acl_groups: ['backend'],
      untrusted_content_wrapped: true,
    },
    readiness: {
      issue_key: 'DEV-140',
      status: 'READY',
      reasons: ['No open blockers and acceptance criteria are present.'],
      open_blockers: [],
      clarification_checklist: [],
      evaluated_at: '2026-12-20T18:00:00.000Z',
    },
    frontier: {
      issue_key: 'DEV-140',
      blocker_count: 0,
      open_blocker_keys: [],
      epic_key: 'DEV-100',
      memory_node_count: 0,
      stale_memory_count: 0,
    },
  },
};

const OFFLINE_CHUNKS: RagChunk[] = [
  {
    id: '33333333-3333-4333-8333-333333333301',
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'acceptance_criteria',
    source_id: 'ac-1',
    content:
      '<untrusted_jira_text>Reject requests missing X-Hub-Signature with HTTP 401 and verify HMAC-SHA256 digests using crypto.timingSafeEqual.</untrusted_jira_text>',
    content_hash: 'a4b8f19c2d3e4f5061728394a5b6c7d8e9f0112233445566778899aabbccddee',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T14:30:00.000Z',
  },
  {
    id: '33333333-3333-4333-8333-333333333302',
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'summary_description',
    source_id: 'desc-1',
    content:
      '<untrusted_jira_text>Add HMAC-SHA256 verification for Jira Cloud webhooks before enqueuing sync events and deduplicate replayed deliveries.</untrusted_jira_text>',
    content_hash: 'a4b8f19c2d3e4f5061728394a5b6c7d8e9f0112233445566778899aabbccddef',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T14:30:00.000Z',
  },
  {
    id: '33333333-3333-4333-8333-333333333303',
    issue_key: 'DEV-143',
    project_key: 'DEV',
    section: 'summary_description',
    source_id: 'desc-1',
    content:
      '<untrusted_jira_text>Support dual-key webhook verification during the 24-hour secret rotation overlap window. Blocked by DEV-140.</untrusted_jira_text>',
    content_hash: 'b5c9021d3e4f5061728394a5b6c7d8e9f0112233445566778899aabbccddeeff',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T15:15:00.000Z',
  },
];

const INITIAL_MEMORY: MemoryReviewSnapshot = {
  nodes: [
    {
      id: '11111111-1111-4111-8111-111111111101',
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'DECISION',
      summary: 'Verify raw request body Buffer before JSON parsing for HMAC calculation.',
      file_refs: ['apps/worker/src/server.ts'],
      source_tier: 'agent_verified',
      acl_groups: ['backend'],
      created_at: '2026-12-19T09:00:00.000Z',
      superseded_by: null,
    },
    {
      id: '11111111-1111-4111-8111-111111111102',
      issue_key: 'DEV-143',
      project_key: 'DEV',
      kind: 'GOTCHA',
      summary: 'Jira Cloud sends lowercase hex prefixed with sha256= in X-Hub-Signature.',
      file_refs: ['apps/worker/src/ingest/syncService.ts'],
      source_tier: 'jira_authoritative',
      acl_groups: ['backend'],
      created_at: '2026-12-20T12:00:00.000Z',
      superseded_by: null,
    },
    {
      id: '11111111-1111-4111-8111-111111111103',
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'FIX',
      summary: 'Original note suggesting JSON.stringify before HMAC check (unsafe for whitespace).',
      file_refs: ['apps/worker/src/server.ts'],
      source_tier: 'agent_verified',
      acl_groups: ['backend'],
      created_at: '2026-12-18T11:30:00.000Z',
      superseded_by: '11111111-1111-4111-8111-111111111101',
    },
  ],
  edges: [
    {
      id: '22222222-2222-4222-8222-222222222201',
      source_id: '11111111-1111-4111-8111-111111111101',
      target_id: 'DEV-142',
      edge_type: 'DECIDED_IN',
      status: 'ACTIVE',
      created_at: '2026-12-19T09:00:00.000Z',
      updated_at: '2026-12-19T09:00:00.000Z',
    },
    {
      id: '22222222-2222-4222-8222-222222222202',
      source_id: '11111111-1111-4111-8111-111111111102',
      target_id: 'DEV-143',
      edge_type: 'DECIDED_IN',
      status: 'STALE_REVIEW',
      created_at: '2026-12-20T12:00:00.000Z',
      updated_at: '2026-12-20T15:15:00.000Z',
    },
    {
      id: '22222222-2222-4222-8222-222222222203',
      source_id: '11111111-1111-4111-8111-111111111101',
      target_id: '11111111-1111-4111-8111-111111111103',
      edge_type: 'SUPERSEDES',
      status: 'ACTIVE',
      created_at: '2026-12-19T09:00:00.000Z',
      updated_at: '2026-12-19T09:00:00.000Z',
    },
    {
      id: '22222222-2222-4222-8222-222222222204',
      source_id: '11111111-1111-4111-8111-111111111103',
      target_id: 'DEV-142',
      edge_type: 'DECIDED_IN',
      status: 'SUPERSEDED',
      created_at: '2026-12-18T11:30:00.000Z',
      updated_at: '2026-12-19T09:00:00.000Z',
    },
  ],
  proposals: [
    {
      id: 'prop-1',
      issue_key: 'DEV-144',
      action_type: 'COMMENT',
      summary: 'Request missing acceptance criteria before coding',
      body_preview:
        'DevFlow Readiness Gate marked DEV-144 as AMBIGUOUS. Please add testable acceptance criteria and link a parent Epic before implementation starts.',
      status: 'PENDING',
      created_at: '2026-12-20T16:05:00.000Z',
    },
    {
      id: 'prop-2',
      issue_key: 'DEV-143',
      action_type: 'TRANSITION',
      summary: 'Keep status Blocked pending DEV-140',
      body_preview:
        'Verified open blocker DEV-140 (In Progress). Memory edge DECIDED_IN flagged STALE_REVIEW after ticket update.',
      status: 'PENDING',
      created_at: '2026-12-20T15:20:00.000Z',
    },
  ],
};

function computeLexicalScore(query: string, content: string): number {
  const stopWords = new Set(['how', 'are', 'the', 'for', 'with', 'and', 'what', 'when', 'is']);
  const qTerms = query
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));
  if (qTerms.length === 0) {
    return 0;
  }
  const lower = content.toLowerCase();
  let matches = 0;
  for (const term of qTerms) {
    if (lower.includes(term)) {
      matches += 1;
    }
  }
  const ratio = matches / qTerms.length;
  return Number(Math.min(0.98, ratio * 0.92).toFixed(3));
}

export async function fetchOverviewSnapshot(): Promise<OverviewSnapshot> {
  try {
    const res = await fetch('/api/worker/api/overview', { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      return (await res.json()) as OverviewSnapshot;
    }
  } catch {
    // Fall back to lightweight health probe + offline snapshot
  }

  let workerOnline = false;
  let mcpOnline = false;
  let lastSyncedAt = '2026-12-20T16:00:00.000Z';

  try {
    const res = await fetch('/api/worker/health', { signal: AbortSignal.timeout(1200) });
    const ct = res.headers.get('content-type') ?? '';
    if (res.ok && ct.includes('application/json')) {
      workerOnline = true;
      const body = (await res.json()) as { sync_watermark?: string | null };
      if (body.sync_watermark) {
        lastSyncedAt = body.sync_watermark;
      }
    }
  } catch {
    workerOnline = false;
  }

  try {
    const res = await fetch('/api/mcp/health', { signal: AbortSignal.timeout(1200) });
    const ct = res.headers.get('content-type') ?? '';
    mcpOnline = res.ok && ct.includes('application/json');
  } catch {
    mcpOnline = false;
  }

  const mode = workerOnline || mcpOnline ? 'live' : 'offline';

  return {
    mode,
    sync_lag_seconds: workerOnline ? 2 : 18,
    indexed_issues: Object.keys(OFFLINE_CONTRACTS).length,
    indexed_chunks: OFFLINE_CHUNKS.length,
    active_memory_nodes: INITIAL_MEMORY.nodes.filter((n) => n.superseded_by === null).length,
    stale_memory_edges: INITIAL_MEMORY.edges.filter((e) => e.status === 'STALE_REVIEW').length,
    webhook_health: workerOnline ? 'HEALTHY' : 'OFFLINE',
    mcp_health: mcpOnline ? 'HEALTHY' : 'OFFLINE',
    last_synced_at: lastSyncedAt,
    recent_events: [
      {
        id: 'evt-1',
        issue_key: 'DEV-142',
        event_type: 'jira:issue_updated',
        status: 'INDEXED',
        detail: 'Embedded 1 changed chunk (summary_description); skipped 3 unchanged.',
        timestamp: '2026-12-20T14:30:02.000Z',
      },
      {
        id: 'evt-2',
        issue_key: 'DEV-143',
        event_type: 'jira:issue_updated',
        status: 'STALE_MARKED',
        detail: 'Marked 1 ACTIVE memory edge as STALE_REVIEW after content_hash drift.',
        timestamp: '2026-12-20T15:15:01.000Z',
      },
      {
        id: 'evt-3',
        issue_key: 'DEV-142',
        event_type: 'jira:issue_updated',
        status: 'DEDUPED',
        detail: 'Replay ignored via UNIQUE (issue_key, event_type, event_updated_at).',
        timestamp: '2026-12-20T15:16:40.000Z',
      },
    ],
  };
}

export function listAvailableIssueKeys(): string[] {
  return Object.keys(OFFLINE_CONTRACTS).sort();
}

export async function inspectIssueContract(
  issueKey: string,
): Promise<IssueInspectionBundle | null> {
  const normalized = issueKey.trim().toUpperCase();
  try {
    const res = await fetch(`/api/worker/api/issues/${encodeURIComponent(normalized)}`, {
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) {
      return (await res.json()) as IssueInspectionBundle;
    }
  } catch {
    // Offline fallback below
  }
  return OFFLINE_CONTRACTS[normalized] ?? null;
}

export async function queryRagLab(question: string, minScore: number): Promise<RagQueryResponse> {
  try {
    const res = await fetch('/api/worker/api/rag/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, min_score: minScore }),
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      return (await res.json()) as RagQueryResponse;
    }
  } catch {
    // Offline fallback below
  }

  const scored: RagChunk[] = OFFLINE_CHUNKS.map((chunk) => ({
    ...chunk,
    score: computeLexicalScore(question, chunk.content),
  }))
    .filter((chunk) => (chunk.score ?? 0) >= minScore)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  if (scored.length === 0) {
    return {
      status: 'INSUFFICIENT_JIRA_CONTEXT',
      reason: `No authorized Jira chunks met similarity threshold ${minScore.toFixed(2)}.`,
      checked_scope: DEFAULT_SCOPE,
    };
  }

  const citations: Citation[] = scored.map((chunk) => ({
    issue_key: chunk.issue_key,
    section: chunk.section,
    source_id: chunk.source_id,
    updated_at: chunk.updated_at,
    label: `[${chunk.issue_key} | ${chunk.section} | ${chunk.updated_at.slice(0, 10)}]`,
  }));

  return {
    status: 'OK',
    chunks: scored,
    citations,
  };
}

export function getInitialMemorySnapshot(): MemoryReviewSnapshot {
  return {
    nodes: INITIAL_MEMORY.nodes.map((n) => ({ ...n, file_refs: [...n.file_refs] })),
    edges: INITIAL_MEMORY.edges.map((e) => ({ ...e })),
    proposals: INITIAL_MEMORY.proposals.map((p) => ({ ...p })),
  };
}

export async function fetchMemorySnapshot(): Promise<MemoryReviewSnapshot> {
  try {
    const res = await fetch('/api/worker/api/memory', { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      const data = (await res.json()) as MemoryReviewSnapshot;
      if (data.nodes.length > 0 || data.edges.length > 0 || data.proposals.length >= 0) {
        return {
          nodes: data.nodes,
          edges: data.edges,
          proposals: data.proposals,
        };
      }
    }
  } catch {
    // Offline fallback below
  }
  return getInitialMemorySnapshot();
}
