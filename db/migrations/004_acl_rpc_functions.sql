-- 004_acl_rpc_functions.sql
-- ACL-enforced vector search and bounded graph-reveal neighbor expansion RPCs

CREATE OR REPLACE FUNCTION match_jira_chunks(
  query_embedding vector(384),
  match_threshold FLOAT,
  match_count INT,
  allowed_projects TEXT[],
  allowed_groups TEXT[],
  filter_issue_key TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  issue_key TEXT,
  project_key TEXT,
  section TEXT,
  source_id TEXT,
  content TEXT,
  content_hash TEXT,
  acl_groups TEXT[],
  updated_at TIMESTAMPTZ,
  score FLOAT
)
LANGUAGE sql
STABLE
AS $$
  -- Critical invariant: apply project, ACL, optional issue key, and similarity
  -- threshold filters BEFORE applying LIMIT match_count.
  WITH filtered AS (
    SELECT
      c.id,
      c.issue_key,
      c.project_key,
      c.section,
      c.source_id,
      c.content,
      c.content_hash,
      c.acl_groups,
      c.updated_at,
      (1.0 - (c.embedding <=> query_embedding))::FLOAT AS score
    FROM jira_chunks c
    WHERE
      c.project_key = ANY(allowed_projects)
      AND (cardinality(c.acl_groups) = 0 OR c.acl_groups && allowed_groups)
      AND (filter_issue_key IS NULL OR c.issue_key = filter_issue_key)
      AND (1.0 - (c.embedding <=> query_embedding)) >= match_threshold
  )
  SELECT
    f.id,
    f.issue_key,
    f.project_key,
    f.section,
    f.source_id,
    f.content,
    f.content_hash,
    f.acl_groups,
    f.updated_at,
    f.score
  FROM filtered f
  ORDER BY f.score DESC
  LIMIT GREATEST(match_count, 0);
$$;

CREATE OR REPLACE FUNCTION expand_graph_neighbors(
  seed_id TEXT,
  edge_types TEXT[],
  max_depth INT,
  allowed_projects TEXT[],
  allowed_groups TEXT[]
)
RETURNS TABLE (
  neighbor_id TEXT,
  neighbor_type TEXT,
  edge_type TEXT,
  edge_status TEXT,
  via_id TEXT,
  depth INT,
  summary TEXT
)
LANGUAGE sql
STABLE
AS $$
  WITH RECURSIVE
  authorized_nodes AS (
    SELECT
      i.issue_key AS node_id,
      'issue'::TEXT AS node_type,
      i.summary AS summary
    FROM issues i
    WHERE
      i.project_key = ANY(allowed_projects)
      AND (cardinality(i.acl_groups) = 0 OR i.acl_groups && allowed_groups)

    UNION ALL

    SELECT
      m.id::TEXT AS node_id,
      'memory_node'::TEXT AS node_type,
      m.summary AS summary
    FROM memory_nodes m
    WHERE
      m.project_key = ANY(allowed_projects)
      AND (cardinality(m.acl_groups) = 0 OR m.acl_groups && allowed_groups)
  ),
  all_edges AS (
    -- Issue dependency links (traversable in both directions)
    SELECT
      il.source_key AS from_id,
      il.target_key AS to_id,
      il.link_type AS edge_type,
      'ACTIVE'::TEXT AS edge_status,
      FALSE AS is_forward_file_ref
    FROM issue_links il

    UNION ALL

    SELECT
      il.target_key AS from_id,
      il.source_key AS to_id,
      il.link_type AS edge_type,
      'ACTIVE'::TEXT AS edge_status,
      FALSE AS is_forward_file_ref
    FROM issue_links il

    UNION ALL

    -- Memory graph edges (traversable in both directions)
    SELECT
      me.source_id AS from_id,
      me.target_id AS to_id,
      me.edge_type AS edge_type,
      me.status AS edge_status,
      (me.edge_type = 'TOUCHES_FILE') AS is_forward_file_ref
    FROM memory_edges me

    UNION ALL

    SELECT
      me.target_id AS from_id,
      me.source_id AS to_id,
      me.edge_type AS edge_type,
      me.status AS edge_status,
      FALSE AS is_forward_file_ref
    FROM memory_edges me
  ),
  walk AS (
    SELECT
      an.node_id AS current_id,
      an.node_type AS current_type,
      NULL::TEXT AS edge_type,
      NULL::TEXT AS edge_status,
      NULL::TEXT AS via_id,
      0 AS depth,
      an.summary AS summary,
      ARRAY[an.node_id]::TEXT[] AS path
    FROM authorized_nodes an
    WHERE an.node_id = seed_id

    UNION ALL

    SELECT
      e.to_id AS current_id,
      COALESCE(target_node.node_type, 'file_ref')::TEXT AS current_type,
      e.edge_type,
      e.edge_status,
      w.current_id AS via_id,
      w.depth + 1 AS depth,
      COALESCE(target_node.summary, e.to_id)::TEXT AS summary,
      w.path || e.to_id AS path
    FROM walk w
    JOIN all_edges e ON e.from_id = w.current_id
    LEFT JOIN authorized_nodes target_node ON target_node.node_id = e.to_id
    WHERE
      w.depth < LEAST(GREATEST(max_depth, 0), 2)
      AND NOT (e.to_id = ANY(w.path))
      AND (
        edge_types IS NULL
        OR cardinality(edge_types) = 0
        OR e.edge_type = ANY(edge_types)
      )
      -- Require target to be an authorized issue/memory_node, OR a forward file_ref leaf
      -- that is NOT an unauthorized issue/memory_node (prevents cross-team leakage via shared files).
      AND (
        target_node.node_id IS NOT NULL
        OR (
          e.is_forward_file_ref
          AND NOT EXISTS (SELECT 1 FROM issues ui WHERE ui.issue_key = e.to_id)
          AND NOT EXISTS (SELECT 1 FROM memory_nodes um WHERE um.id::TEXT = e.to_id)
        )
      )
  )
  SELECT
    w.current_id AS neighbor_id,
    w.current_type AS neighbor_type,
    w.edge_type,
    w.edge_status,
    w.via_id,
    w.depth,
    w.summary
  FROM walk w
  WHERE w.depth > 0
  ORDER BY w.depth ASC, w.current_id ASC;
$$;
