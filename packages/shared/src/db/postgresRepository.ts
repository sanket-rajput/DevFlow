import { Pool } from 'pg';
import type { AclScope, IssueKey } from '../schemas/common.js';
import type {
  FrontierSummary,
  MemoryEdge,
  MemoryEdgeStatus,
  MemoryEdgeType,
  MemoryKind,
  MemoryNode,
  MemorySourceTier,
} from '../schemas/memory.js';
import type { RagChunk, RagQueryResponse, RagSection } from '../schemas/rag.js';
import type { IssueLink, IssueLinkType, TicketContract } from '../schemas/ticket.js';
import { buildCitation } from '../utils/citation.js';
import type {
  DevFlowRepository,
  GraphNeighbor,
  ProjectInput,
  RecordMemoryNodeInput,
  SearchChunksOptions,
  SyncEventInput,
  UpsertChunkInput,
} from './types.js';

interface IssueRow {
  issue_key: string;
  project_key: string;
  epic_key: string | null;
  status: string;
  priority: string | null;
  summary: string;
  description_clean: string;
  acceptance_criteria: string[];
  constraints: string[];
  missing_fields: string[];
  content_hash: string;
  acl_groups: string[];
  updated_at: Date | string;
}

interface BlockerRow {
  source_key: string;
  target_key: string;
  link_type: IssueLinkType;
  target_status: string | null;
}

interface ChunkMatchRow {
  id: string;
  issue_key: string;
  project_key: string;
  section: RagSection;
  source_id: string;
  content: string;
  content_hash: string;
  acl_groups: string[];
  updated_at: Date | string;
  score: number;
}

interface MemoryNodeRow {
  id: string;
  issue_key: string;
  project_key: string;
  kind: MemoryKind;
  summary: string;
  file_refs: string[];
  source_tier: MemorySourceTier;
  acl_groups: string[];
  created_at: Date | string;
  superseded_by: string | null;
}

interface NeighborRow {
  neighbor_id: string;
  neighbor_type: 'issue' | 'memory_node' | 'file_ref';
  edge_type: IssueLinkType | MemoryEdgeType;
  edge_status: MemoryEdgeStatus;
  via_id: string;
  depth: number;
  summary: string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function formatPgVector(embedding: readonly number[]): string {
  const parts: string[] = new Array<string>(embedding.length);
  for (let i = 0; i < embedding.length; i++) {
    const val = embedding[i];
    if (val === undefined || !Number.isFinite(val)) {
      throw new Error(`Invalid non-finite embedding value at index ${i}`);
    }
    parts[i] = String(val);
  }
  return `[${parts.join(',')}]`;
}

function mapMemoryNodeRow(row: MemoryNodeRow): MemoryNode {
  return {
    id: row.id,
    issue_key: row.issue_key,
    project_key: row.project_key,
    kind: row.kind,
    summary: row.summary,
    file_refs: Array.isArray(row.file_refs) ? row.file_refs : [],
    source_tier: row.source_tier,
    acl_groups: Array.isArray(row.acl_groups) ? row.acl_groups : [],
    created_at: toIsoString(row.created_at),
    superseded_by: row.superseded_by,
  };
}

export class PostgresRepository implements DevFlowRepository {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async upsertProject(project: ProjectInput): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO projects (project_key, name, last_synced_at)
      VALUES ($1, $2, $3)
      ON CONFLICT (project_key) DO UPDATE SET
        name = EXCLUDED.name,
        last_synced_at = COALESCE(EXCLUDED.last_synced_at, projects.last_synced_at)
      `,
      [project.project_key, project.name, project.last_synced_at ?? null],
    );
  }

  async upsertIssue(contract: TicketContract): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO issues (
        issue_key, project_key, epic_key, status, priority, summary,
        description_clean, acceptance_criteria, constraints, missing_fields,
        content_hash, acl_groups, updated_at, synced_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12::text[], $13, NOW())
      ON CONFLICT (issue_key) DO UPDATE SET
        project_key = EXCLUDED.project_key,
        epic_key = EXCLUDED.epic_key,
        status = EXCLUDED.status,
        priority = EXCLUDED.priority,
        summary = EXCLUDED.summary,
        description_clean = EXCLUDED.description_clean,
        acceptance_criteria = EXCLUDED.acceptance_criteria,
        constraints = EXCLUDED.constraints,
        missing_fields = EXCLUDED.missing_fields,
        content_hash = EXCLUDED.content_hash,
        acl_groups = EXCLUDED.acl_groups,
        updated_at = EXCLUDED.updated_at,
        synced_at = NOW()
      `,
      [
        contract.issue_key,
        contract.project_key,
        contract.epic_key,
        contract.status,
        contract.priority,
        contract.summary,
        contract.description_clean,
        JSON.stringify(contract.acceptance_criteria),
        JSON.stringify(contract.constraints),
        JSON.stringify(contract.missing_fields),
        contract.content_hash,
        contract.acl_groups,
        contract.updated_at,
      ],
    );
  }

  async upsertIssueLinks(links: IssueLink[]): Promise<void> {
    if (links.length === 0) {
      return;
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const link of links) {
        await client.query(
          `
          INSERT INTO issue_links (source_key, target_key, link_type)
          VALUES ($1, $2, $3)
          ON CONFLICT (source_key, target_key, link_type) DO NOTHING
          `,
          [link.source_key, link.target_key, link.link_type],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getIssueContract(issueKey: IssueKey, scope: AclScope): Promise<TicketContract | null> {
    const issueResult = await this.pool.query<IssueRow>(
      `
      SELECT
        issue_key, project_key, epic_key, status, priority, summary,
        description_clean, acceptance_criteria, constraints, missing_fields,
        content_hash, acl_groups, updated_at
      FROM issues
      WHERE
        issue_key = $1
        AND project_key = ANY($2::text[])
        AND (cardinality(acl_groups) = 0 OR acl_groups && $3::text[])
      `,
      [issueKey, scope.allowed_projects, scope.allowed_groups],
    );

    const row = issueResult.rows[0];
    if (!row) {
      return null;
    }

    const blockerResult = await this.pool.query<BlockerRow>(
      `
      SELECT
        il.source_key,
        il.target_key,
        il.link_type,
        t.status AS target_status
      FROM issue_links il
      LEFT JOIN issues t ON t.issue_key = il.target_key
      WHERE il.source_key = $1 AND il.link_type = 'is_blocked_by'
      ORDER BY il.target_key ASC
      `,
      [issueKey],
    );

    const blockers: IssueLink[] = blockerResult.rows.map((b) => ({
      source_key: b.source_key,
      target_key: b.target_key,
      link_type: b.link_type,
      target_status: b.target_status ?? undefined,
    }));

    return {
      issue_key: row.issue_key,
      project_key: row.project_key,
      epic_key: row.epic_key,
      status: row.status,
      priority: row.priority,
      summary: row.summary,
      description_clean: row.description_clean,
      acceptance_criteria: Array.isArray(row.acceptance_criteria) ? row.acceptance_criteria : [],
      constraints: Array.isArray(row.constraints) ? row.constraints : [],
      blockers,
      missing_fields: Array.isArray(row.missing_fields) ? row.missing_fields : [],
      content_hash: row.content_hash,
      updated_at: toIsoString(row.updated_at),
      acl_groups: Array.isArray(row.acl_groups) ? row.acl_groups : [],
      untrusted_content_wrapped: true,
    };
  }

  async upsertChunks(chunks: UpsertChunkInput[]): Promise<void> {
    if (chunks.length === 0) {
      return;
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const chunk of chunks) {
        const vectorLiteral = formatPgVector(chunk.embedding);
        await client.query(
          `
          INSERT INTO jira_chunks (
            issue_key, project_key, section, source_id, content,
            content_hash, acl_groups, updated_at, embedding
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7::text[], $8, $9::vector(384))
          ON CONFLICT (issue_key, section, source_id) DO UPDATE SET
            project_key = EXCLUDED.project_key,
            content = EXCLUDED.content,
            content_hash = EXCLUDED.content_hash,
            acl_groups = EXCLUDED.acl_groups,
            updated_at = EXCLUDED.updated_at,
            embedding = EXCLUDED.embedding
          `,
          [
            chunk.issue_key,
            chunk.project_key,
            chunk.section,
            chunk.source_id,
            chunk.content,
            chunk.content_hash,
            chunk.acl_groups,
            chunk.updated_at,
            vectorLiteral,
          ],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async searchChunks(
    embedding: readonly number[],
    scope: AclScope,
    options: SearchChunksOptions = {},
  ): Promise<RagQueryResponse> {
    const topK = Math.max(0, options.top_k ?? 6);
    const minScore = options.min_score ?? 0.45;
    const vectorLiteral = formatPgVector(embedding);

    const result = await this.pool.query<ChunkMatchRow>(
      `
      SELECT
        id, issue_key, project_key, section, source_id, content,
        content_hash, acl_groups, updated_at, score
      FROM match_jira_chunks(
        $1::vector(384),
        $2::float8,
        $3::int,
        $4::text[],
        $5::text[],
        $6::text
      )
      `,
      [
        vectorLiteral,
        minScore,
        topK,
        scope.allowed_projects,
        scope.allowed_groups,
        options.issue_key ?? null,
      ],
    );

    if (result.rows.length === 0) {
      return {
        status: 'INSUFFICIENT_JIRA_CONTEXT',
        reason: `No authorized Jira chunks met similarity threshold ${minScore}.`,
        checked_scope: {
          allowed_projects: [...scope.allowed_projects],
          allowed_groups: [...scope.allowed_groups],
        },
      };
    }

    const chunks: RagChunk[] = result.rows.map((row) => ({
      id: row.id,
      issue_key: row.issue_key,
      project_key: row.project_key,
      section: row.section,
      source_id: row.source_id,
      content: row.content,
      content_hash: row.content_hash,
      acl_groups: Array.isArray(row.acl_groups) ? row.acl_groups : [],
      updated_at: toIsoString(row.updated_at),
      score: Number(row.score),
    }));

    return {
      status: 'OK',
      chunks,
      citations: chunks.map((chunk) => buildCitation(chunk)),
    };
  }

  async getFrontierSummary(issueKey: IssueKey, scope: AclScope): Promise<FrontierSummary | null> {
    const issueResult = await this.pool.query<{ epic_key: string | null }>(
      `
      SELECT epic_key
      FROM issues
      WHERE
        issue_key = $1
        AND project_key = ANY($2::text[])
        AND (cardinality(acl_groups) = 0 OR acl_groups && $3::text[])
      `,
      [issueKey, scope.allowed_projects, scope.allowed_groups],
    );

    const issueRow = issueResult.rows[0];
    if (!issueRow) {
      return null;
    }

    const blockersResult = await this.pool.query<{
      target_key: string;
      target_status: string | null;
    }>(
      `
      SELECT il.target_key, t.status AS target_status
      FROM issue_links il
      LEFT JOIN issues t ON t.issue_key = il.target_key
      WHERE il.source_key = $1 AND il.link_type = 'is_blocked_by'
      ORDER BY il.target_key ASC
      `,
      [issueKey],
    );

    const closed = new Set(['done', 'closed', 'resolved', 'cancelled', 'canceled']);
    const openBlockerKeys = blockersResult.rows
      .filter((row) => !row.target_status || !closed.has(row.target_status.trim().toLowerCase()))
      .map((row) => row.target_key);

    const memoryResult = await this.pool.query<{
      node_count: string;
      stale_count: string;
    }>(
      `
      WITH visible_nodes AS (
        SELECT id
        FROM memory_nodes
        WHERE
          issue_key = $1
          AND project_key = ANY($2::text[])
          AND (cardinality(acl_groups) = 0 OR acl_groups && $3::text[])
      )
      SELECT
        (SELECT COUNT(*)::text FROM visible_nodes) AS node_count,
        (
          SELECT COUNT(*)::text
          FROM memory_edges me
          WHERE
            me.status = 'STALE_REVIEW'
            AND (
              me.target_id = $1
              OR me.source_id IN (SELECT id::text FROM visible_nodes)
              OR me.target_id IN (SELECT id::text FROM visible_nodes)
            )
        ) AS stale_count
      `,
      [issueKey, scope.allowed_projects, scope.allowed_groups],
    );

    const counts = memoryResult.rows[0];
    return {
      issue_key: issueKey,
      blocker_count: blockersResult.rows.length,
      open_blocker_keys: openBlockerKeys,
      epic_key: issueRow.epic_key,
      memory_node_count: Number(counts?.node_count ?? 0),
      stale_memory_count: Number(counts?.stale_count ?? 0),
    };
  }

  async expandNeighbors(
    nodeId: string,
    edgeTypes: readonly (IssueLinkType | MemoryEdgeType)[],
    depth: number,
    scope: AclScope,
  ): Promise<GraphNeighbor[]> {
    const result = await this.pool.query<NeighborRow>(
      `
      SELECT
        neighbor_id, neighbor_type, edge_type, edge_status, via_id, depth, summary
      FROM expand_graph_neighbors($1, $2::text[], $3::int, $4::text[], $5::text[])
      `,
      [nodeId, [...edgeTypes], depth, scope.allowed_projects, scope.allowed_groups],
    );

    return result.rows.map((row) => ({
      neighbor_id: row.neighbor_id,
      neighbor_type: row.neighbor_type,
      edge_type: row.edge_type,
      edge_status: row.edge_status,
      via_id: row.via_id,
      depth: Number(row.depth),
      summary: row.summary,
    }));
  }

  async recordMemoryNode(input: RecordMemoryNodeInput): Promise<MemoryNode> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const inserted = input.id
        ? await client.query<MemoryNodeRow>(
            `
            INSERT INTO memory_nodes (
              id, issue_key, project_key, kind, summary, file_refs,
              source_tier, acl_groups, created_at
            )
            VALUES ($1::uuid, $2, $3, $4, $5, $6::jsonb, $7, $8::text[], COALESCE($9::timestamptz, NOW()))
            RETURNING
              id, issue_key, project_key, kind, summary, file_refs,
              source_tier, acl_groups, created_at, superseded_by
            `,
            [
              input.id,
              input.issue_key,
              input.project_key,
              input.kind,
              input.summary,
              JSON.stringify(input.file_refs ?? []),
              input.source_tier ?? 'agent_verified',
              input.acl_groups ?? [],
              input.created_at ?? null,
            ],
          )
        : await client.query<MemoryNodeRow>(
            `
            INSERT INTO memory_nodes (
              issue_key, project_key, kind, summary, file_refs,
              source_tier, acl_groups, created_at
            )
            VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::text[], COALESCE($8::timestamptz, NOW()))
            RETURNING
              id, issue_key, project_key, kind, summary, file_refs,
              source_tier, acl_groups, created_at, superseded_by
            `,
            [
              input.issue_key,
              input.project_key,
              input.kind,
              input.summary,
              JSON.stringify(input.file_refs ?? []),
              input.source_tier ?? 'agent_verified',
              input.acl_groups ?? [],
              input.created_at ?? null,
            ],
          );

      const nodeRow = inserted.rows[0];
      if (!nodeRow) {
        throw new Error('Failed to insert memory node');
      }

      await client.query(
        `
        INSERT INTO memory_edges (source_id, target_id, edge_type, status)
        VALUES ($1, $2, 'DECIDED_IN', 'ACTIVE')
        ON CONFLICT (source_id, target_id, edge_type) DO UPDATE SET
          status = 'ACTIVE',
          updated_at = NOW()
        `,
        [nodeRow.id, input.issue_key],
      );

      for (const fileRef of input.file_refs ?? []) {
        await client.query(
          `
          INSERT INTO memory_edges (source_id, target_id, edge_type, status)
          VALUES ($1, $2, 'TOUCHES_FILE', 'ACTIVE')
          ON CONFLICT (source_id, target_id, edge_type) DO UPDATE SET
            status = 'ACTIVE',
            updated_at = NOW()
          `,
          [nodeRow.id, fileRef],
        );
      }

      if (input.supersedes_id) {
        await client.query(
          `
          UPDATE memory_nodes
          SET superseded_by = $1::uuid
          WHERE id = $2::uuid
          `,
          [nodeRow.id, input.supersedes_id],
        );

        await client.query(
          `
          UPDATE memory_edges
          SET status = 'SUPERSEDED', updated_at = NOW()
          WHERE source_id = $1 AND edge_type <> 'SUPERSEDES'
          `,
          [input.supersedes_id],
        );

        await client.query(
          `
          INSERT INTO memory_edges (source_id, target_id, edge_type, status)
          VALUES ($1, $2, 'SUPERSEDES', 'ACTIVE')
          ON CONFLICT (source_id, target_id, edge_type) DO UPDATE SET
            status = 'ACTIVE',
            updated_at = NOW()
          `,
          [nodeRow.id, input.supersedes_id],
        );
      }

      await client.query('COMMIT');
      return mapMemoryNodeRow(nodeRow);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async markMemoryEdgesStaleForIssue(issueKey: IssueKey): Promise<number> {
    const result = await this.pool.query(
      `
      UPDATE memory_edges me
      SET status = 'STALE_REVIEW', updated_at = NOW()
      WHERE
        me.status = 'ACTIVE'
        AND (
          me.target_id = $1
          OR me.source_id IN (
            SELECT id::text FROM memory_nodes WHERE issue_key = $1
          )
        )
      `,
      [issueKey],
    );
    return result.rowCount ?? 0;
  }

  async recordSyncEventIfNew(event: SyncEventInput): Promise<boolean> {
    const result = await this.pool.query(
      `
      INSERT INTO sync_events (issue_key, event_type, event_updated_at, payload_hash)
      VALUES ($1, $2, $3::timestamptz, $4)
      ON CONFLICT (issue_key, event_type, event_updated_at) DO NOTHING
      RETURNING id
      `,
      [event.issue_key, event.event_type, event.event_updated_at, event.payload_hash],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async listIssueContentHashes(): Promise<Map<string, string>> {
    const result = await this.pool.query<{ issue_key: string; content_hash: string }>(
      `SELECT issue_key, content_hash FROM issues`,
    );
    const map = new Map<string, string>();
    for (const row of result.rows) {
      map.set(row.issue_key, row.content_hash);
    }
    return map;
  }

  async listChunkContentHashes(): Promise<Map<string, string>> {
    const result = await this.pool.query<{
      issue_key: string;
      section: string;
      source_id: string;
      content_hash: string;
    }>(`SELECT issue_key, section, source_id, content_hash FROM jira_chunks`);
    const map = new Map<string, string>();
    for (const row of result.rows) {
      map.set(`${row.issue_key}|${row.section}|${row.source_id}`, row.content_hash);
    }
    return map;
  }

  async listIssues(scope: AclScope): Promise<TicketContract[]> {
    const result = await this.pool.query<IssueRow>(
      `
      SELECT
        issue_key, project_key, epic_key, status, priority, summary,
        description_clean, acceptance_criteria, constraints, missing_fields,
        content_hash, acl_groups, updated_at
      FROM issues
      WHERE
        project_key = ANY($1::text[])
        AND (cardinality(acl_groups) = 0 OR acl_groups && $2::text[])
      ORDER BY issue_key ASC
      `,
      [scope.allowed_projects, scope.allowed_groups],
    );

    const blockerResult = await this.pool.query<BlockerRow>(
      `
      SELECT
        il.source_key,
        il.target_key,
        il.link_type,
        t.status AS target_status
      FROM issue_links il
      LEFT JOIN issues t ON t.issue_key = il.target_key
      WHERE il.link_type = 'is_blocked_by'
      ORDER BY il.source_key ASC, il.target_key ASC
      `,
    );

    const blockersBySource = new Map<string, IssueLink[]>();
    for (const b of blockerResult.rows) {
      const list = blockersBySource.get(b.source_key) ?? [];
      list.push({
        source_key: b.source_key,
        target_key: b.target_key,
        link_type: b.link_type,
        target_status: b.target_status ?? undefined,
      });
      blockersBySource.set(b.source_key, list);
    }

    return result.rows.map((row) => ({
      issue_key: row.issue_key,
      project_key: row.project_key,
      epic_key: row.epic_key,
      status: row.status,
      priority: row.priority,
      summary: row.summary,
      description_clean: row.description_clean,
      acceptance_criteria: Array.isArray(row.acceptance_criteria) ? row.acceptance_criteria : [],
      constraints: Array.isArray(row.constraints) ? row.constraints : [],
      blockers: blockersBySource.get(row.issue_key) ?? [],
      missing_fields: Array.isArray(row.missing_fields) ? row.missing_fields : [],
      content_hash: row.content_hash,
      updated_at: toIsoString(row.updated_at),
      acl_groups: Array.isArray(row.acl_groups) ? row.acl_groups : [],
      untrusted_content_wrapped: true,
    }));
  }

  async listMemoryNodes(scope: AclScope): Promise<MemoryNode[]> {
    const result = await this.pool.query<MemoryNodeRow>(
      `
      SELECT
        id, issue_key, project_key, kind, summary, file_refs,
        source_tier, acl_groups, created_at, superseded_by
      FROM memory_nodes
      WHERE
        project_key = ANY($1::text[])
        AND (cardinality(acl_groups) = 0 OR acl_groups && $2::text[])
      ORDER BY created_at DESC
      `,
      [scope.allowed_projects, scope.allowed_groups],
    );
    return result.rows.map(mapMemoryNodeRow);
  }

  async listMemoryEdges(scope: AclScope): Promise<MemoryEdge[]> {
    const result = await this.pool.query<{
      id: string;
      source_id: string;
      target_id: string;
      edge_type: MemoryEdgeType;
      status: MemoryEdgeStatus;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `
      WITH visible_nodes AS (
        SELECT id::text AS node_id
        FROM memory_nodes
        WHERE
          project_key = ANY($1::text[])
          AND (cardinality(acl_groups) = 0 OR acl_groups && $2::text[])
      ),
      visible_issues AS (
        SELECT issue_key
        FROM issues
        WHERE
          project_key = ANY($1::text[])
          AND (cardinality(acl_groups) = 0 OR acl_groups && $2::text[])
      )
      SELECT
        me.id, me.source_id, me.target_id, me.edge_type, me.status,
        me.created_at, me.updated_at
      FROM memory_edges me
      WHERE
        me.source_id IN (SELECT node_id FROM visible_nodes)
        OR me.target_id IN (SELECT node_id FROM visible_nodes)
        OR me.target_id IN (SELECT issue_key FROM visible_issues)
      ORDER BY me.updated_at DESC
      `,
      [scope.allowed_projects, scope.allowed_groups],
    );
    return result.rows.map((row) => ({
      id: row.id,
      source_id: row.source_id,
      target_id: row.target_id,
      edge_type: row.edge_type,
      status: row.status,
      created_at: toIsoString(row.created_at),
      updated_at: toIsoString(row.updated_at),
    }));
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
