-- 005_oauth_connector.sql
-- OAuth 2.1 + MCP Authorization Spec (2026-07-28) schema for ChatGPT & Claude remote connectors.
-- Idempotent migration compatible with self-hosted pgvector/pgvector:pg16 and Supabase Free.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS oauth_clients (
  client_id TEXT PRIMARY KEY,
  client_type TEXT NOT NULL CHECK (client_type IN ('dcr', 'cimd')),
  client_name TEXT NOT NULL,
  redirect_uris JSONB NOT NULL,
  application_type TEXT NOT NULL DEFAULT 'web',
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jira_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_key TEXT NOT NULL UNIQUE,
  auth_method TEXT NOT NULL CHECK (auth_method IN ('atlassian_3lo', 'byok_vault')),
  jira_base_url TEXT NOT NULL,
  jira_cloud_id TEXT,
  jira_account_email TEXT,
  encrypted_credentials BYTEA NOT NULL,
  credential_iv BYTEA NOT NULL,
  credential_tag BYTEA NOT NULL,
  allowed_projects JSONB NOT NULL DEFAULT '[]'::jsonb,
  token_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jira_connections_tenant_key
  ON jira_connections (tenant_key);

CREATE TABLE IF NOT EXISTS oauth_authorization_codes (
  code_hash TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
  tenant_key TEXT NOT NULL REFERENCES jira_connections(tenant_key) ON DELETE CASCADE,
  redirect_uri TEXT NOT NULL,
  scope TEXT NOT NULL,
  resource TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  code_challenge_method TEXT NOT NULL CHECK (code_challenge_method = 'S256'),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_oauth_auth_codes_expires_at
  ON oauth_authorization_codes (expires_at);

CREATE INDEX IF NOT EXISTS idx_oauth_auth_codes_tenant_key
  ON oauth_authorization_codes (tenant_key);

CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
  tenant_key TEXT NOT NULL REFERENCES jira_connections(tenant_key) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  resource TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  rotated_from_hash TEXT
);

CREATE INDEX IF NOT EXISTS idx_oauth_refresh_tokens_expires_at
  ON oauth_refresh_tokens (expires_at);

CREATE INDEX IF NOT EXISTS idx_oauth_refresh_tokens_tenant_key
  ON oauth_refresh_tokens (tenant_key);

-- Helper cleanup function for expired single-use authorization codes and refresh tokens.
CREATE OR REPLACE FUNCTION cleanup_expired_oauth_records()
RETURNS TABLE (
  deleted_codes BIGINT,
  deleted_refresh_tokens BIGINT
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_codes BIGINT;
  v_tokens BIGINT;
BEGIN
  DELETE FROM oauth_authorization_codes
  WHERE expires_at < NOW() OR used_at IS NOT NULL;
  GET DIAGNOSTICS v_codes = ROW_COUNT;

  DELETE FROM oauth_refresh_tokens
  WHERE expires_at < NOW() OR (revoked_at IS NOT NULL AND revoked_at < NOW() - INTERVAL '1 day');
  GET DIAGNOSTICS v_tokens = ROW_COUNT;

  RETURN QUERY SELECT v_codes, v_tokens;
END;
$$;
