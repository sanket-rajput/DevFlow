-- 002_pgvector_chunks.sql
-- Grounded Jira chunk storage with 384-dim pgvector HNSW cosine index

CREATE TABLE IF NOT EXISTS jira_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_key TEXT NOT NULL REFERENCES issues(issue_key) ON DELETE CASCADE,
  project_key TEXT NOT NULL,
  section TEXT NOT NULL CHECK (
    section IN ('summary_description', 'acceptance_criteria', 'comment', 'epic_context')
  ),
  source_id TEXT NOT NULL,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  acl_groups TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  updated_at TIMESTAMPTZ NOT NULL,
  embedding vector(384) NOT NULL,
  UNIQUE (issue_key, section, source_id)
);

CREATE INDEX IF NOT EXISTS idx_jira_chunks_embedding_hnsw
  ON jira_chunks USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_jira_chunks_acl_groups_gin
  ON jira_chunks USING gin (acl_groups);

CREATE INDEX IF NOT EXISTS idx_jira_chunks_project_issue
  ON jira_chunks (project_key, issue_key);
