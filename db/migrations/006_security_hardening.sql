-- 006_security_hardening.sql
-- Zero-downtime AES-256-GCM key rotation metadata and worker webhook dead-letter table.
-- Idempotent migration compatible with pgvector/pgvector:pg16 and Supabase Free.

ALTER TABLE jira_connections
  ADD COLUMN IF NOT EXISTS key_version TEXT NOT NULL DEFAULT 'v1';

CREATE INDEX IF NOT EXISTS idx_jira_connections_key_version
  ON jira_connections (key_version);

CREATE TABLE IF NOT EXISTS webhook_dead_letters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 1,
  last_error TEXT NOT NULL,
  failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_webhook_dead_letters_issue_key
  ON webhook_dead_letters (issue_key);

CREATE INDEX IF NOT EXISTS idx_webhook_dead_letters_failed_at
  ON webhook_dead_letters (failed_at DESC);
