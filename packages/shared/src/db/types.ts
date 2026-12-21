import type { AclScope, IsoTimestamp, IssueKey, ProjectKey } from '../schemas/common.js';
import type {
  FrontierSummary,
  MemoryEdge,
  MemoryEdgeStatus,
  MemoryEdgeType,
  MemoryKind,
  MemoryNode,
  MemorySourceTier,
} from '../schemas/memory.js';
import type { RagChunk, RagQueryResponse } from '../schemas/rag.js';
import type { IssueLink, IssueLinkType, TicketContract } from '../schemas/ticket.js';

export interface ProjectInput {
  project_key: ProjectKey;
  name: string;
  last_synced_at?: IsoTimestamp | null;
}

export interface UpsertChunkInput extends RagChunk {
  embedding: number[];
}

export interface SearchChunksOptions {
  top_k?: number;
  min_score?: number;
  issue_key?: IssueKey;
}

export interface GraphNeighbor {
  neighbor_id: string;
  neighbor_type: 'issue' | 'memory_node' | 'file_ref';
  edge_type: IssueLinkType | MemoryEdgeType;
  edge_status: MemoryEdgeStatus;
  via_id: string;
  depth: number;
  summary: string;
}

export interface RecordMemoryNodeInput {
  id?: string;
  issue_key: IssueKey;
  project_key: ProjectKey;
  kind: MemoryKind;
  summary: string;
  file_refs?: string[];
  source_tier?: MemorySourceTier;
  acl_groups?: string[];
  supersedes_id?: string | null;
  created_at?: IsoTimestamp;
}

export interface SyncEventInput {
  issue_key: IssueKey;
  event_type: string;
  event_updated_at: IsoTimestamp;
  payload_hash: string;
}

export interface DevFlowRepository {
  upsertProject(project: ProjectInput): Promise<void>;
  upsertIssue(contract: TicketContract): Promise<void>;
  upsertIssueLinks(links: IssueLink[]): Promise<void>;
  getIssueContract(issueKey: IssueKey, scope: AclScope): Promise<TicketContract | null>;

  upsertChunks(chunks: UpsertChunkInput[]): Promise<void>;
  searchChunks(
    embedding: readonly number[],
    scope: AclScope,
    options?: SearchChunksOptions,
  ): Promise<RagQueryResponse>;

  getFrontierSummary(issueKey: IssueKey, scope: AclScope): Promise<FrontierSummary | null>;
  expandNeighbors(
    nodeId: string,
    edgeTypes: readonly (IssueLinkType | MemoryEdgeType)[],
    depth: number,
    scope: AclScope,
  ): Promise<GraphNeighbor[]>;

  recordMemoryNode(input: RecordMemoryNodeInput): Promise<MemoryNode>;
  markMemoryEdgesStaleForIssue(issueKey: IssueKey): Promise<number>;

  recordSyncEventIfNew(event: SyncEventInput): Promise<boolean>;

  // Cache hydration & live dashboard read helpers
  listIssueContentHashes(): Promise<Map<string, string>>;
  listChunkContentHashes(): Promise<Map<string, string>>;
  listIssues(scope: AclScope): Promise<TicketContract[]>;
  listMemoryNodes(scope: AclScope): Promise<MemoryNode[]>;
  listMemoryEdges(scope: AclScope): Promise<MemoryEdge[]>;

  close(): Promise<void>;
}

export interface CreateRepositoryOptions {
  databaseUrl?: string;
  useInMemory?: boolean;
}
