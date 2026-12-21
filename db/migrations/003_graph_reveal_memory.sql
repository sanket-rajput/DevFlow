-- 003_graph_reveal_memory.sql
-- Progressive Graph-Reveal Memory nodes and edges

CREATE TABLE IF NOT EXISTS memory_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_key TEXT NOT NULL,
  project_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('DECISION', 'FIX', 'GOTCHA', 'ARCHITECTURE_NOTE')),
  summary TEXT NOT NULL,
  file_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_tier TEXT NOT NULL DEFAULT 'agent_verified' CHECK (
    source_tier IN ('jira_authoritative', 'agent_verified')
  ),
  acl_groups TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  superseded_by UUID NULL REFERENCES memory_nodes(id)
);

CREATE INDEX IF NOT EXISTS idx_memory_nodes_issue_key ON memory_nodes (issue_key);
CREATE INDEX IF NOT EXISTS idx_memory_nodes_project_key ON memory_nodes (project_key);
CREATE INDEX IF NOT EXISTS idx_memory_nodes_acl_groups_gin ON memory_nodes USING gin (acl_groups);

CREATE TABLE IF NOT EXISTS memory_edges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  edge_type TEXT NOT NULL CHECK (
    edge_type IN ('DECIDED_IN', 'SUPERSEDES', 'TOUCHES_FILE', 'SOLVES')
  ),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    status IN ('ACTIVE', 'STALE_REVIEW', 'SUPERSEDED')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_id, target_id, edge_type)
);

CREATE INDEX IF NOT EXISTS idx_memory_edges_source_id ON memory_edges (source_id);
CREATE INDEX IF NOT EXISTS idx_memory_edges_target_id ON memory_edges (target_id);
