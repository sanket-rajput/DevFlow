import { randomUUID } from 'node:crypto';
import type { AclScope, IssueKey } from '../schemas/common.js';
import type { FrontierSummary, MemoryEdge, MemoryEdgeType, MemoryNode } from '../schemas/memory.js';
import type { RagChunk, RagQueryResponse } from '../schemas/rag.js';
import type { IssueLink, IssueLinkType, TicketContract } from '../schemas/ticket.js';
import { hasAclAccess } from '../utils/acl.js';
import { buildCitation } from '../utils/citation.js';
import { cosineSimilarity } from '../utils/vector.js';
import type {
  DevFlowRepository,
  GraphNeighbor,
  ProjectInput,
  RecordMemoryNodeInput,
  SearchChunksOptions,
  SyncEventInput,
  UpsertChunkInput,
} from './types.js';

const CLOSED_STATUSES = new Set(['done', 'closed', 'resolved', 'cancelled', 'canceled']);

function isOpenStatus(status: string | undefined): boolean {
  if (!status) {
    return true;
  }
  return !CLOSED_STATUSES.has(status.trim().toLowerCase());
}

interface StoredEdge {
  from_id: string;
  to_id: string;
  edge_type: IssueLinkType | MemoryEdgeType;
  edge_status: MemoryEdge['status'];
  is_forward_file_ref: boolean;
}

export class InMemoryRepository implements DevFlowRepository {
  private readonly projects = new Map<string, ProjectInput>();
  private readonly issues = new Map<string, TicketContract>();
  private readonly issueLinks = new Map<string, IssueLink>();
  private readonly chunks = new Map<string, UpsertChunkInput>();
  private readonly memoryNodes = new Map<string, MemoryNode>();
  private readonly memoryEdges = new Map<string, MemoryEdge>();
  private readonly syncEvents = new Set<string>();

  async upsertProject(project: ProjectInput): Promise<void> {
    this.projects.set(project.project_key, { ...project });
  }

  async upsertIssue(contract: TicketContract): Promise<void> {
    this.issues.set(contract.issue_key, {
      ...contract,
      acceptance_criteria: [...contract.acceptance_criteria],
      constraints: [...contract.constraints],
      blockers: contract.blockers.map((b) => ({ ...b })),
      missing_fields: [...contract.missing_fields],
      acl_groups: [...contract.acl_groups],
    });
  }

  async upsertIssueLinks(links: IssueLink[]): Promise<void> {
    for (const link of links) {
      const key = `${link.source_key}|${link.target_key}|${link.link_type}`;
      this.issueLinks.set(key, { ...link });
    }
  }

  async getIssueContract(issueKey: IssueKey, scope: AclScope): Promise<TicketContract | null> {
    const issue = this.issues.get(issueKey);
    if (!issue) {
      return null;
    }
    if (!hasAclAccess(issue.project_key, issue.acl_groups, scope)) {
      return null;
    }

    const blockers: IssueLink[] = [];
    for (const link of this.issueLinks.values()) {
      if (link.source_key === issueKey && link.link_type === 'is_blocked_by') {
        const target = this.issues.get(link.target_key);
        blockers.push({
          ...link,
          target_status: target?.status ?? link.target_status,
        });
      }
    }

    return {
      ...issue,
      blockers: blockers.length > 0 ? blockers : issue.blockers.map((b) => ({ ...b })),
      acceptance_criteria: [...issue.acceptance_criteria],
      constraints: [...issue.constraints],
      missing_fields: [...issue.missing_fields],
      acl_groups: [...issue.acl_groups],
    };
  }

  async upsertChunks(chunks: UpsertChunkInput[]): Promise<void> {
    for (const chunk of chunks) {
      const uniqueKey = `${chunk.issue_key}|${chunk.section}|${chunk.source_id}`;
      this.chunks.set(uniqueKey, {
        ...chunk,
        acl_groups: [...chunk.acl_groups],
        embedding: [...chunk.embedding],
      });
    }
  }

  async searchChunks(
    embedding: readonly number[],
    scope: AclScope,
    options: SearchChunksOptions = {},
  ): Promise<RagQueryResponse> {
    const topK = Math.max(0, options.top_k ?? 6);
    const minScore = options.min_score ?? 0.45;
    const filterIssueKey = options.issue_key;

    // Critical invariant: filter by project ACL, group ACL, optional issue key,
    // and similarity threshold BEFORE slicing top_k.
    const scored: RagChunk[] = [];
    for (const chunk of this.chunks.values()) {
      if (!hasAclAccess(chunk.project_key, chunk.acl_groups, scope)) {
        continue;
      }
      if (filterIssueKey && chunk.issue_key !== filterIssueKey) {
        continue;
      }
      const score = cosineSimilarity(embedding, chunk.embedding);
      if (score < minScore) {
        continue;
      }
      const { embedding: _embedding, ...withoutEmbedding } = chunk;
      scored.push({
        ...withoutEmbedding,
        acl_groups: [...withoutEmbedding.acl_groups],
        score,
      });
    }

    scored.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const limited = scored.slice(0, topK);

    if (limited.length === 0) {
      return {
        status: 'INSUFFICIENT_JIRA_CONTEXT',
        reason: `No authorized Jira chunks met similarity threshold ${minScore}.`,
        checked_scope: {
          allowed_projects: [...scope.allowed_projects],
          allowed_groups: [...scope.allowed_groups],
        },
      };
    }

    return {
      status: 'OK',
      chunks: limited,
      citations: limited.map((chunk) => buildCitation(chunk)),
    };
  }

  async getFrontierSummary(issueKey: IssueKey, scope: AclScope): Promise<FrontierSummary | null> {
    const issue = this.issues.get(issueKey);
    if (!issue || !hasAclAccess(issue.project_key, issue.acl_groups, scope)) {
      return null;
    }

    const blockerLinks = new Map<string, IssueLink>();
    for (const b of issue.blockers) {
      if (b.link_type === 'is_blocked_by') {
        blockerLinks.set(b.target_key, b);
      }
    }
    for (const link of this.issueLinks.values()) {
      if (link.source_key === issueKey && link.link_type === 'is_blocked_by') {
        const target = this.issues.get(link.target_key);
        blockerLinks.set(link.target_key, {
          ...link,
          target_status: target?.status ?? link.target_status,
        });
      }
    }

    const openBlockerKeys: string[] = [];
    for (const [targetKey, link] of blockerLinks.entries()) {
      const target = this.issues.get(targetKey);
      const effectiveStatus = target?.status ?? link.target_status;
      if (isOpenStatus(effectiveStatus)) {
        openBlockerKeys.push(targetKey);
      }
    }

    const visibleNodeIds = new Set<string>();
    for (const node of this.memoryNodes.values()) {
      if (node.issue_key === issueKey && hasAclAccess(node.project_key, node.acl_groups, scope)) {
        visibleNodeIds.add(node.id);
      }
    }

    let staleCount = 0;
    for (const edge of this.memoryEdges.values()) {
      const linkedToIssue =
        edge.target_id === issueKey ||
        visibleNodeIds.has(edge.source_id) ||
        visibleNodeIds.has(edge.target_id);
      if (linkedToIssue && edge.status === 'STALE_REVIEW') {
        staleCount += 1;
      }
    }

    return {
      issue_key: issueKey,
      blocker_count: blockerLinks.size,
      open_blocker_keys: openBlockerKeys.sort(),
      epic_key: issue.epic_key,
      memory_node_count: visibleNodeIds.size,
      stale_memory_count: staleCount,
    };
  }

  async expandNeighbors(
    nodeId: string,
    edgeTypes: readonly (IssueLinkType | MemoryEdgeType)[],
    depth: number,
    scope: AclScope,
  ): Promise<GraphNeighbor[]> {
    const maxDepth = Math.min(Math.max(Math.trunc(depth), 0), 2);
    const allowedEdgeSet = edgeTypes.length > 0 ? new Set(edgeTypes) : null;

    const authorizedNode = (
      id: string,
    ): { type: 'issue' | 'memory_node'; summary: string } | null => {
      const issue = this.issues.get(id);
      if (issue && hasAclAccess(issue.project_key, issue.acl_groups, scope)) {
        return { type: 'issue', summary: issue.summary };
      }
      const mem = this.memoryNodes.get(id);
      if (mem && hasAclAccess(mem.project_key, mem.acl_groups, scope)) {
        return { type: 'memory_node', summary: mem.summary };
      }
      return null;
    };

    if (!authorizedNode(nodeId) || maxDepth === 0) {
      return [];
    }

    const adjacency = new Map<string, StoredEdge[]>();
    const addEdge = (edge: StoredEdge): void => {
      const list = adjacency.get(edge.from_id) ?? [];
      list.push(edge);
      adjacency.set(edge.from_id, list);
    };

    for (const link of this.issueLinks.values()) {
      addEdge({
        from_id: link.source_key,
        to_id: link.target_key,
        edge_type: link.link_type,
        edge_status: 'ACTIVE',
        is_forward_file_ref: false,
      });
      addEdge({
        from_id: link.target_key,
        to_id: link.source_key,
        edge_type: link.link_type,
        edge_status: 'ACTIVE',
        is_forward_file_ref: false,
      });
    }

    for (const edge of this.memoryEdges.values()) {
      addEdge({
        from_id: edge.source_id,
        to_id: edge.target_id,
        edge_type: edge.edge_type,
        edge_status: edge.status,
        is_forward_file_ref: edge.edge_type === 'TOUCHES_FILE',
      });
      addEdge({
        from_id: edge.target_id,
        to_id: edge.source_id,
        edge_type: edge.edge_type,
        edge_status: edge.status,
        is_forward_file_ref: false,
      });
    }

    interface QueueEntry {
      id: string;
      depth: number;
      path: string[];
    }

    const results: GraphNeighbor[] = [];
    const queue: QueueEntry[] = [{ id: nodeId, depth: 0, path: [nodeId] }];

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || current.depth >= maxDepth) {
        continue;
      }

      const outgoing = adjacency.get(current.id) ?? [];
      for (const edge of outgoing) {
        if (current.path.includes(edge.to_id)) {
          continue;
        }
        if (allowedEdgeSet && !allowedEdgeSet.has(edge.edge_type)) {
          continue;
        }

        const targetAuth = authorizedNode(edge.to_id);
        const isKnownUnauthorizedEntity =
          this.issues.has(edge.to_id) || this.memoryNodes.has(edge.to_id);
        if (!targetAuth && (!edge.is_forward_file_ref || isKnownUnauthorizedEntity)) {
          continue;
        }

        const nextDepth = current.depth + 1;
        results.push({
          neighbor_id: edge.to_id,
          neighbor_type: targetAuth ? targetAuth.type : 'file_ref',
          edge_type: edge.edge_type,
          edge_status: edge.edge_status,
          via_id: current.id,
          depth: nextDepth,
          summary: targetAuth ? targetAuth.summary : edge.to_id,
        });

        queue.push({
          id: edge.to_id,
          depth: nextDepth,
          path: [...current.path, edge.to_id],
        });
      }
    }

    results.sort((a, b) => a.depth - b.depth || a.neighbor_id.localeCompare(b.neighbor_id));
    return results;
  }

  async recordMemoryNode(input: RecordMemoryNodeInput): Promise<MemoryNode> {
    const now = input.created_at ?? new Date().toISOString();
    const id = input.id ?? randomUUID();

    const node: MemoryNode = {
      id,
      issue_key: input.issue_key,
      project_key: input.project_key,
      kind: input.kind,
      summary: input.summary,
      file_refs: [...(input.file_refs ?? [])],
      source_tier: input.source_tier ?? 'agent_verified',
      acl_groups: [...(input.acl_groups ?? [])],
      created_at: now,
      superseded_by: null,
    };

    this.memoryNodes.set(id, node);

    // Link node to its originating Jira issue
    this.upsertMemoryEdge({
      source_id: id,
      target_id: input.issue_key,
      edge_type: 'DECIDED_IN',
      status: 'ACTIVE',
      timestamp: now,
    });

    // Link node to referenced files
    for (const fileRef of node.file_refs) {
      this.upsertMemoryEdge({
        source_id: id,
        target_id: fileRef,
        edge_type: 'TOUCHES_FILE',
        status: 'ACTIVE',
        timestamp: now,
      });
    }

    if (input.supersedes_id) {
      const oldNode = this.memoryNodes.get(input.supersedes_id);
      if (oldNode) {
        this.memoryNodes.set(oldNode.id, {
          ...oldNode,
          superseded_by: id,
        });
      }

      // Flip non-SUPERSEDES outgoing edges of the old node to SUPERSEDED
      for (const [edgeKey, edge] of this.memoryEdges.entries()) {
        if (edge.source_id === input.supersedes_id && edge.edge_type !== 'SUPERSEDES') {
          this.memoryEdges.set(edgeKey, {
            ...edge,
            status: 'SUPERSEDED',
            updated_at: now,
          });
        }
      }

      this.upsertMemoryEdge({
        source_id: id,
        target_id: input.supersedes_id,
        edge_type: 'SUPERSEDES',
        status: 'ACTIVE',
        timestamp: now,
      });
    }

    return {
      ...node,
      file_refs: [...node.file_refs],
      acl_groups: [...node.acl_groups],
    };
  }

  /**
   * Direct edge insertion helper useful for seeding fixtures in tests.
   */
  async upsertMemoryEdgeDirect(edge: MemoryEdge): Promise<void> {
    const key = `${edge.source_id}|${edge.target_id}|${edge.edge_type}`;
    this.memoryEdges.set(key, { ...edge });
  }

  /**
   * Direct memory node getter useful for inspecting supersession state.
   */
  async getMemoryNodeById(id: string): Promise<MemoryNode | null> {
    const node = this.memoryNodes.get(id);
    if (!node) {
      return null;
    }
    return {
      ...node,
      file_refs: [...node.file_refs],
      acl_groups: [...node.acl_groups],
    };
  }

  /**
   * Lists edges touching a node ID (source or target) for verification.
   */
  async getMemoryEdgesForNode(nodeId: string): Promise<MemoryEdge[]> {
    const out: MemoryEdge[] = [];
    for (const edge of this.memoryEdges.values()) {
      if (edge.source_id === nodeId || edge.target_id === nodeId) {
        out.push({ ...edge });
      }
    }
    return out;
  }

  async markMemoryEdgesStaleForIssue(issueKey: IssueKey): Promise<number> {
    const now = new Date().toISOString();
    const issueNodeIds = new Set<string>();
    for (const node of this.memoryNodes.values()) {
      if (node.issue_key === issueKey) {
        issueNodeIds.add(node.id);
      }
    }

    let updated = 0;
    for (const [edgeKey, edge] of this.memoryEdges.entries()) {
      const touchesIssue = edge.target_id === issueKey || issueNodeIds.has(edge.source_id);
      if (touchesIssue && edge.status === 'ACTIVE') {
        this.memoryEdges.set(edgeKey, {
          ...edge,
          status: 'STALE_REVIEW',
          updated_at: now,
        });
        updated += 1;
      }
    }

    return updated;
  }

  async recordSyncEventIfNew(event: SyncEventInput): Promise<boolean> {
    const normalizedTime = new Date(event.event_updated_at).toISOString();
    const key = `${event.issue_key}|${event.event_type}|${normalizedTime}`;
    if (this.syncEvents.has(key)) {
      return false;
    }
    this.syncEvents.add(key);
    return true;
  }

  async listIssueContentHashes(): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const [key, issue] of this.issues.entries()) {
      map.set(key, issue.content_hash);
    }
    return map;
  }

  async listChunkContentHashes(): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const [key, chunk] of this.chunks.entries()) {
      map.set(key, chunk.content_hash);
    }
    return map;
  }

  async listIssues(scope: AclScope): Promise<TicketContract[]> {
    const out: TicketContract[] = [];
    for (const issue of this.issues.values()) {
      if (!hasAclAccess(issue.project_key, issue.acl_groups, scope)) {
        continue;
      }
      const hydrated = await this.getIssueContract(issue.issue_key, scope);
      if (hydrated) {
        out.push(hydrated);
      }
    }
    out.sort((a, b) => a.issue_key.localeCompare(b.issue_key));
    return out;
  }

  async listMemoryNodes(scope: AclScope): Promise<MemoryNode[]> {
    const out: MemoryNode[] = [];
    for (const node of this.memoryNodes.values()) {
      if (hasAclAccess(node.project_key, node.acl_groups, scope)) {
        out.push({
          ...node,
          file_refs: [...node.file_refs],
          acl_groups: [...node.acl_groups],
        });
      }
    }
    out.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return out;
  }

  async listMemoryEdges(scope: AclScope): Promise<MemoryEdge[]> {
    const visibleNodeIds = new Set<string>();
    for (const node of this.memoryNodes.values()) {
      if (hasAclAccess(node.project_key, node.acl_groups, scope)) {
        visibleNodeIds.add(node.id);
      }
    }
    const visibleIssues = new Set<string>();
    for (const issue of this.issues.values()) {
      if (hasAclAccess(issue.project_key, issue.acl_groups, scope)) {
        visibleIssues.add(issue.issue_key);
      }
    }
    const out: MemoryEdge[] = [];
    for (const edge of this.memoryEdges.values()) {
      if (
        visibleNodeIds.has(edge.source_id) ||
        visibleNodeIds.has(edge.target_id) ||
        visibleIssues.has(edge.target_id)
      ) {
        out.push({ ...edge });
      }
    }
    out.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return out;
  }

  async close(): Promise<void> {
    // Nothing to release for the in-memory adapter.
  }

  private upsertMemoryEdge(params: {
    source_id: string;
    target_id: string;
    edge_type: MemoryEdgeType;
    status: MemoryEdge['status'];
    timestamp: string;
  }): void {
    const key = `${params.source_id}|${params.target_id}|${params.edge_type}`;
    const existing = this.memoryEdges.get(key);
    this.memoryEdges.set(key, {
      id: existing?.id ?? randomUUID(),
      source_id: params.source_id,
      target_id: params.target_id,
      edge_type: params.edge_type,
      status: params.status,
      created_at: existing?.created_at ?? params.timestamp,
      updated_at: params.timestamp,
    });
  }
}
