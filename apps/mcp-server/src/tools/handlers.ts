import {
  type AclScope,
  type Citation,
  type DevFlowRepository,
  type FrontierSummary,
  type GraphNeighbor,
  type IssueLink,
  type IssueLinkType,
  type MemoryEdgeType,
  type MemoryKind,
  type MemoryNode,
  type RagChunk,
  type RagQueryResponse,
  type ReadinessReport,
  type SeedRevealResponse,
  InMemoryRepository,
  hasAclAccess,
  normalizeVector,
} from '@devflow/shared';
import type { BoundedTtlCache } from '../cache.js';

/**
 * Minimal embedder contract shared between the MCP server and worker.
 * Kept local so `@devflow/mcp-server` has zero compile coupling to `@devflow/worker`.
 */
export interface QueryEmbedder {
  readonly modelName: string;
  readonly dimension: number;
  embedTexts(texts: readonly string[]): Promise<number[][]>;
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'how',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'that',
  'the',
  'this',
  'to',
  'what',
  'when',
  'where',
  'which',
  'with',
]);

function fnv1aHash(token: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function tokenize(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));

  const features: string[] = [];
  for (const token of rawTokens) {
    features.push(token);
    if (token.length > 4 && token.endsWith('s')) {
      features.push(token.slice(0, -1));
    }
    if (token.length > 5 && token.endsWith('ing')) {
      features.push(token.slice(0, -3));
    }
    if (token.length > 4 && token.endsWith('ed')) {
      features.push(token.slice(0, -2));
    }
    if (token.length >= 5) {
      for (let i = 0; i <= token.length - 4; i++) {
        features.push(`#${token.slice(i, i + 4)}`);
      }
    }
  }
  return features;
}

export class LocalHashQueryEmbedder implements QueryEmbedder {
  readonly modelName = 'deterministic-hash-384';
  readonly dimension: number;

  constructor(dimension = 384) {
    this.dimension = dimension;
  }

  async embedTexts(texts: readonly string[]): Promise<number[][]> {
    return texts.map((text) => {
      const vec = new Array<number>(this.dimension).fill(0);
      for (const feature of tokenize(text)) {
        const index = fnv1aHash(feature, 0x811c9dc5) % this.dimension;
        const sign = (fnv1aHash(feature, 0x9e3779b9) & 1) === 0 ? 1 : -1;
        const weight = feature.startsWith('#') ? 0.35 : 1.0;
        vec[index] = (vec[index] ?? 0) + sign * weight;
      }
      return normalizeVector(vec);
    });
  }
}

import { ByokMissingCredentialsError, type ByokResolution } from '../byok.js';

export class InsufficientScopeError extends Error {
  readonly code = 'insufficient_scope';
  readonly requiredScope: string;

  constructor(requiredScope: string) {
    super(`Insufficient scope: tool requires "${requiredScope}".`);
    this.name = 'InsufficientScopeError';
    this.requiredScope = requiredScope;
  }
}

export interface ToolContext {
  repo: DevFlowRepository;
  embedder: QueryEmbedder;
  scope: AclScope;
  defaultMinScore: number;
  defaultTopK: number;
  maxContextChars: number;
  maxNeighborNodes?: number;
  tenantKey?: string | null;
  readinessCache?: BoundedTtlCache<ReadinessReport>;
  frontierCache?: BoundedTtlCache<FrontierSummary>;
  byok?: ByokResolution;
  grantedScopes?: ReadonlySet<string>;
}

export const EXPENSIVE_TOOLS = new Set(['query_jira_rag', 'reveal_seed', 'expand_neighbors']);

export function requiredScopeForTool(toolName: string): string | null {
  switch (toolName) {
    case 'connect_jira_check':
    case 'reveal_seed':
    case 'verify_ticket_readiness':
    case 'expand_neighbors':
    case 'query_jira_rag':
    case 'list_blockers':
      return 'jira:read';
    case 'record_agent_memory':
      return 'memory:write';
    default:
      return null;
  }
}

function assertByokIfConfigured(ctx: ToolContext, requiredScope?: string): void {
  if (requiredScope && ctx.grantedScopes && !ctx.grantedScopes.has(requiredScope)) {
    throw new InsufficientScopeError(requiredScope);
  }
  if (ctx.byok && !ctx.byok.ok) {
    throw new ByokMissingCredentialsError(ctx.byok.missing, ctx.byok.guidance);
  }
}

export interface ConnectJiraCheckResult {
  configured: boolean;
  source: 'headers' | 'env' | 'none';
  tenant_key: string | null;
  allowed_projects: string[];
  missing: string[];
  guidance: string;
}

export function handleConnectJiraCheck(ctx: ToolContext): ConnectJiraCheckResult {
  if (!ctx.byok) {
    return {
      configured: true,
      source: 'env',
      tenant_key: null,
      allowed_projects: [...ctx.scope.allowed_projects],
      missing: [],
      guidance: 'DevFlow MCP is connected with caller scope ready.',
    };
  }
  if (!ctx.byok.ok) {
    return {
      configured: false,
      source: 'none',
      tenant_key: null,
      allowed_projects: [...ctx.scope.allowed_projects],
      missing: [...ctx.byok.missing],
      guidance: ctx.byok.guidance,
    };
  }
  return {
    configured: true,
    source: ctx.byok.credentials.source,
    tenant_key: ctx.byok.tenantKey,
    allowed_projects: [...ctx.scope.allowed_projects],
    missing: [],
    guidance: `BYOK Jira credentials resolved via ${ctx.byok.credentials.source} for tenant ${ctx.byok.tenantKey}. Raw credentials are never stored or logged.`,
  };
}

const CLOSED_STATUSES = new Set(['done', 'closed', 'resolved', 'cancelled', 'canceled']);

function isOpenStatus(status: string | undefined): boolean {
  if (!status) {
    return true;
  }
  return !CLOSED_STATUSES.has(status.trim().toLowerCase());
}

function applyChunkBudget(
  chunks: readonly RagChunk[],
  maxChars: number,
): { kept: RagChunk[]; truncated: boolean } {
  const kept: RagChunk[] = [];
  let used = 0;
  let truncated = false;

  for (const chunk of chunks) {
    const cost = chunk.content.length;
    if (kept.length > 0 && used + cost > maxChars) {
      truncated = true;
      break;
    }
    kept.push(chunk);
    used += cost;
  }

  return { kept, truncated };
}

async function getCachedFrontierSummary(
  ctx: ToolContext,
  issueKey: string,
  contentHash: string,
): Promise<FrontierSummary | null> {
  const cacheKey = `${ctx.tenantKey ?? 'default'}|${issueKey}|${contentHash}`;
  const cached = ctx.frontierCache?.get(cacheKey);
  if (cached) {
    return cached;
  }
  const frontier = await ctx.repo.getFrontierSummary(issueKey, ctx.scope);
  if (frontier) {
    ctx.frontierCache?.set(cacheKey, frontier);
  }
  return frontier;
}

export type RevealSeedResult = SeedRevealResponse & {
  data_boundary: {
    raw_quote_fields: string[];
    summary_fields: string[];
    raw_quote_delimited: true;
    trust_level: 'untrusted_jira_data';
  };
};

export async function handleRevealSeed(
  ctx: ToolContext,
  input: { issue_key: string },
): Promise<RevealSeedResult> {
  assertByokIfConfigured(ctx, 'jira:read');
  const contract = await ctx.repo.getIssueContract(input.issue_key, ctx.scope);
  if (!contract) {
    throw new Error(`Issue ${input.issue_key} not found or outside caller ACL scope.`);
  }
  const frontier = await getCachedFrontierSummary(ctx, input.issue_key, contract.content_hash);
  if (!frontier) {
    throw new Error(`Frontier summary unavailable for ${input.issue_key}.`);
  }
  return {
    contract,
    frontier,
    data_boundary: {
      raw_quote_fields: ['contract.description_clean'],
      summary_fields: ['frontier', 'contract.acceptance_criteria', 'contract.constraints'],
      raw_quote_delimited: true,
      trust_level: 'untrusted_jira_data',
    },
  };
}

export async function handleVerifyTicketReadiness(
  ctx: ToolContext,
  input: { issue_key: string },
): Promise<ReadinessReport> {
  assertByokIfConfigured(ctx, 'jira:read');
  const contract = await ctx.repo.getIssueContract(input.issue_key, ctx.scope);
  if (!contract) {
    throw new Error(`Issue ${input.issue_key} not found or outside caller ACL scope.`);
  }

  const cacheKey = `${ctx.tenantKey ?? 'default'}|${input.issue_key}|${contract.content_hash}`;
  const cached = ctx.readinessCache?.get(cacheKey);
  if (cached) {
    return cached;
  }

  const openBlockers: IssueLink[] = contract.blockers.filter(
    (link) => link.link_type === 'is_blocked_by' && isOpenStatus(link.target_status),
  );

  const reasons: string[] = [];
  const checklist: string[] = [];

  if (openBlockers.length > 0) {
    for (const blocker of openBlockers) {
      const statusLabel = blocker.target_status ?? 'Unknown/Open';
      reasons.push(`Blocked by ${blocker.target_key} (status: ${statusLabel}).`);
      checklist.push(`Wait for or resolve blocker ${blocker.target_key} before implementing.`);
    }
    const blockedReport: ReadinessReport = {
      issue_key: contract.issue_key,
      status: 'BLOCKED',
      reasons,
      open_blockers: openBlockers,
      clarification_checklist: checklist,
      evaluated_at: new Date().toISOString(),
    };
    ctx.readinessCache?.set(cacheKey, blockedReport);
    return blockedReport;
  }

  const criticalMissing = contract.missing_fields.filter(
    (field) => field === 'summary' || field === 'description' || field === 'acceptance_criteria',
  );
  if (contract.acceptance_criteria.length === 0 || criticalMissing.length > 0) {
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
    const ambiguousReport: ReadinessReport = {
      issue_key: contract.issue_key,
      status: 'AMBIGUOUS',
      reasons,
      open_blockers: [],
      clarification_checklist: checklist,
      evaluated_at: new Date().toISOString(),
    };
    ctx.readinessCache?.set(cacheKey, ambiguousReport);
    return ambiguousReport;
  }

  const readyReport: ReadinessReport = {
    issue_key: contract.issue_key,
    status: 'READY',
    reasons: ['No open blockers and acceptance criteria are present.'],
    open_blockers: [],
    clarification_checklist: [],
    evaluated_at: new Date().toISOString(),
  };
  ctx.readinessCache?.set(cacheKey, readyReport);
  return readyReport;
}

export async function handleExpandNeighbors(
  ctx: ToolContext,
  input: {
    node_id: string;
    edge_types?: (IssueLinkType | MemoryEdgeType)[];
    max_depth?: number;
  },
): Promise<{
  seed_id: string;
  max_depth: number;
  neighbors: GraphNeighbor[];
  total_available: number;
  max_nodes: number;
  truncated: boolean;
  token_budget_chars: number;
  data_boundary: 'untrusted_jira_data';
  acl_scope: AclScope;
}> {
  assertByokIfConfigured(ctx, 'jira:read');
  const effectiveDepth = Math.min(Math.max(Math.trunc(input.max_depth ?? 1), 0), 2);
  const maxNodes = Math.max(1, ctx.maxNeighborNodes ?? 50);
  const rawNeighbors = await ctx.repo.expandNeighbors(
    input.node_id,
    input.edge_types ?? [],
    effectiveDepth,
    ctx.scope,
  );

  const bounded: GraphNeighbor[] = [];
  let usedChars = 0;
  let truncated = rawNeighbors.length > maxNodes;

  for (const neighbor of rawNeighbors.slice(0, maxNodes)) {
    const cost = neighbor.summary.length + neighbor.neighbor_id.length + 32;
    if (bounded.length > 0 && usedChars + cost > ctx.maxContextChars) {
      truncated = true;
      break;
    }
    bounded.push(neighbor);
    usedChars += cost;
  }

  return {
    seed_id: input.node_id,
    max_depth: effectiveDepth,
    neighbors: bounded,
    total_available: rawNeighbors.length,
    max_nodes: maxNodes,
    truncated,
    token_budget_chars: ctx.maxContextChars,
    data_boundary: 'untrusted_jira_data',
    acl_scope: ctx.scope,
  };
}

export type QueryJiraRagResult = RagQueryResponse & {
  truncated?: boolean;
  metadata?: {
    embedder: string;
    min_score: number;
    top_k: number;
    data_boundary: 'untrusted_jira_data';
    raw_quote_delimited: true;
  };
};

export async function handleQueryJiraRag(
  ctx: ToolContext,
  input: {
    question: string;
    issue_key?: string;
    project_key?: string;
    top_k?: number;
    min_score?: number;
  },
): Promise<QueryJiraRagResult> {
  assertByokIfConfigured(ctx, 'jira:read');
  const topK = input.top_k ?? ctx.defaultTopK;
  const minScore = input.min_score ?? ctx.defaultMinScore;

  // Caller can narrow scope to a specific project, NEVER widen beyond caller ACL.
  let effectiveScope: AclScope = ctx.scope;
  if (input.project_key) {
    if (!ctx.scope.allowed_projects.includes(input.project_key)) {
      return {
        status: 'INSUFFICIENT_JIRA_CONTEXT',
        reason: `Requested project ${input.project_key} is outside caller ACL scope.`,
        checked_scope: {
          allowed_projects: [...ctx.scope.allowed_projects],
          allowed_groups: [...ctx.scope.allowed_groups],
        },
      };
    }
    effectiveScope = {
      allowed_projects: [input.project_key],
      allowed_groups: [...ctx.scope.allowed_groups],
    };
  }

  const [embedding] = await ctx.embedder.embedTexts([input.question]);
  if (!embedding) {
    throw new Error('Embedder returned empty vector array.');
  }

  const response = await ctx.repo.searchChunks(embedding, effectiveScope, {
    top_k: topK,
    min_score: minScore,
    issue_key: input.issue_key,
  });

  if (response.status === 'INSUFFICIENT_JIRA_CONTEXT') {
    return {
      ...response,
      metadata: {
        embedder: ctx.embedder.modelName,
        min_score: minScore,
        top_k: topK,
        data_boundary: 'untrusted_jira_data',
        raw_quote_delimited: true,
      },
    };
  }

  const { kept, truncated } = applyChunkBudget(response.chunks, ctx.maxContextChars);
  const keptSourceKeys = new Set(
    kept.map((c: RagChunk) => `${c.issue_key}|${c.section}|${c.source_id}`),
  );
  const uniqueIssues = new Map<string, { contentHash: string; updatedAt: string }>();
  for (const chunk of kept) {
    if (!uniqueIssues.has(chunk.issue_key)) {
      uniqueIssues.set(chunk.issue_key, {
        contentHash: chunk.content_hash,
        updatedAt: chunk.updated_at,
      });
    }
  }

  const frontierByIssue = new Map<string, FrontierSummary | null>();
  await Promise.all(
    [...uniqueIssues.entries()].map(async ([issueKey, info]) => {
      const frontier = await getCachedFrontierSummary(ctx, issueKey, info.contentHash);
      frontierByIssue.set(issueKey, frontier);
    }),
  );

  const citations = response.citations
    .filter((c: Citation) => keptSourceKeys.has(`${c.issue_key}|${c.section}|${c.source_id}`))
    .map((citation) => {
      const frontier = frontierByIssue.get(citation.issue_key);
      return {
        ...citation,
        stale_memory_count: frontier?.stale_memory_count ?? 0,
        last_synced_at: citation.updated_at,
      };
    });

  return {
    status: 'OK',
    chunks: kept,
    citations,
    truncated,
    metadata: {
      embedder: ctx.embedder.modelName,
      min_score: minScore,
      top_k: topK,
      data_boundary: 'untrusted_jira_data',
      raw_quote_delimited: true,
    },
  };
}

export async function handleRecordAgentMemory(
  ctx: ToolContext,
  input: {
    issue_key: string;
    project_key: string;
    kind: MemoryKind;
    summary: string;
    file_refs?: string[];
    supersedes_id?: string | null;
    source_tier?: string;
  },
): Promise<{ node: MemoryNode; source_tier_enforced: 'agent_verified' }> {
  assertByokIfConfigured(ctx, 'memory:write');
  // Server-gated invariant: agent writes cannot claim jira_authoritative tier.
  if (input.source_tier && input.source_tier !== 'agent_verified') {
    throw new Error(
      'Permission denied: agent tools may only record source_tier="agent_verified" memory.',
    );
  }

  if (!hasAclAccess(input.project_key, ctx.scope.allowed_groups, ctx.scope)) {
    throw new Error(`Caller ACL does not permit writing memory in project ${input.project_key}.`);
  }

  if (input.supersedes_id && ctx.repo instanceof InMemoryRepository) {
    const existing = await ctx.repo.getMemoryNodeById(input.supersedes_id);
    if (existing && existing.source_tier === 'jira_authoritative') {
      throw new Error(
        `Cannot supersede jira_authoritative memory node ${input.supersedes_id} via agent write.`,
      );
    }
  }

  const contract = await ctx.repo.getIssueContract(input.issue_key, ctx.scope);
  const aclGroups =
    contract && contract.acl_groups.length > 0
      ? [...contract.acl_groups]
      : [...ctx.scope.allowed_groups];

  const node = await ctx.repo.recordMemoryNode({
    issue_key: input.issue_key,
    project_key: input.project_key,
    kind: input.kind,
    summary: input.summary,
    file_refs: input.file_refs ?? [],
    source_tier: 'agent_verified',
    acl_groups: aclGroups,
    supersedes_id: input.supersedes_id ?? null,
  });

  return { node, source_tier_enforced: 'agent_verified' };
}

export async function handleListBlockers(
  ctx: ToolContext,
  input: { issue_key: string },
): Promise<{
  issue_key: string;
  is_blocked: boolean;
  open_count: number;
  blockers: Array<{
    target_key: string;
    link_type: IssueLinkType;
    status: string;
    summary: string | null;
    is_open: boolean;
  }>;
}> {
  assertByokIfConfigured(ctx, 'jira:read');
  const contract = await ctx.repo.getIssueContract(input.issue_key, ctx.scope);
  if (!contract) {
    throw new Error(`Issue ${input.issue_key} not found or outside caller ACL scope.`);
  }

  const blockers = await Promise.all(
    contract.blockers
      .filter((link) => link.link_type === 'is_blocked_by')
      .map(async (link) => {
        const targetContract = await ctx.repo.getIssueContract(link.target_key, ctx.scope);
        const status = targetContract?.status ?? link.target_status ?? 'Unknown';
        return {
          target_key: link.target_key,
          link_type: link.link_type,
          status,
          summary: targetContract?.summary ?? null,
          is_open: isOpenStatus(status),
        };
      }),
  );

  const openCount = blockers.filter((b) => b.is_open).length;
  return {
    issue_key: contract.issue_key,
    is_blocked: openCount > 0,
    open_count: openCount,
    blockers,
  };
}
