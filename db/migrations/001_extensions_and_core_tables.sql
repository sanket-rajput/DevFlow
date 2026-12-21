-- 001_extensions_and_core_tables.sql
-- Idempotent foundation schema for DevFlow (PostgreSQL 16 + pgvector)

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS projects (
  project_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issues (
  issue_key TEXT PRIMARY KEY,
  project_key TEXT NOT NULL REFERENCES projects(project_key) ON DELETE CASCADE,
  epic_key TEXT,
  status TEXT NOT NULL,
  priority TEXT,
  summary TEXT NOT NULL,
  description_clean TEXT NOT NULL DEFAULT '',
  acceptance_criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
  constraints JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_hash TEXT NOT NULL,
  acl_groups TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  updated_at TIMESTAMPTZ NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_issues_project_key ON issues (project_key);
CREATE INDEX IF NOT EXISTS idx_issues_epic_key ON issues (epic_key);
CREATE INDEX IF NOT EXISTS idx_issues_acl_groups_gin ON issues USING gin (acl_groups);

CREATE TABLE IF NOT EXISTS issue_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key TEXT NOT NULL REFERENCES issues(issue_key) ON DELETE CASCADE,
  target_key TEXT NOT NULL,
  link_type TEXT NOT NULL CHECK (link_type IN ('blocks', 'is_blocked_by', 'relates_to', 'parent_epic')),
  UNIQUE (source_key, target_key, link_type)
);

CREATE INDEX IF NOT EXISTS idx_issue_links_source_key ON issue_links (source_key);
CREATE INDEX IF NOT EXISTS idx_issue_links_target_key ON issue_links (target_key);

CREATE TABLE IF NOT EXISTS sync_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_updated_at TIMESTAMPTZ NOT NULL,
  payload_hash TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (issue_key, event_type, event_updated_at)
);

CREATE INDEX IF NOT EXISTS idx_sync_events_issue_key ON sync_events (issue_key);
