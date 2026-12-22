import { Pool } from 'pg';

export interface OAuthClientRecord {
  client_id: string;
  client_type: 'dcr' | 'cimd';
  client_name: string;
  redirect_uris: string[];
  application_type: string;
  metadata_json: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface JiraConnectionRecord {
  tenant_key: string;
  auth_method: 'atlassian_3lo' | 'byok_vault';
  jira_base_url: string;
  jira_cloud_id: string | null;
  jira_account_email: string | null;
  encrypted_credentials: Buffer;
  credential_iv: Buffer;
  credential_tag: Buffer;
  allowed_projects: string[];
  token_expires_at: string | null;
  key_version?: string;
  created_at: string;
  updated_at: string;
}

export interface OAuthAuthCodeRecord {
  code_hash: string;
  client_id: string;
  tenant_key: string;
  redirect_uri: string;
  scope: string;
  resource: string;
  code_challenge: string;
  code_challenge_method: 'S256';
  expires_at: string;
  used_at: string | null;
}

export interface OAuthRefreshTokenRecord {
  token_hash: string;
  client_id: string;
  tenant_key: string;
  scope: string;
  resource: string;
  expires_at: string;
  revoked_at: string | null;
  rotated_from_hash: string | null;
}

export interface OAuthStore {
  upsertClient(client: Omit<OAuthClientRecord, 'created_at' | 'updated_at'>): Promise<void>;
  getClient(clientId: string): Promise<OAuthClientRecord | null>;

  upsertJiraConnection(
    conn: Omit<JiraConnectionRecord, 'created_at' | 'updated_at'>,
  ): Promise<void>;
  getJiraConnection(tenantKey: string): Promise<JiraConnectionRecord | null>;
  listJiraConnectionsByKeyVersion?(
    keyVersion: string,
    limit: number,
  ): Promise<JiraConnectionRecord[]>;

  saveAuthCode(code: Omit<OAuthAuthCodeRecord, 'used_at'>): Promise<void>;
  consumeAuthCode(codeHash: string): Promise<OAuthAuthCodeRecord | null>;

  saveRefreshToken(token: Omit<OAuthRefreshTokenRecord, 'revoked_at'>): Promise<void>;
  getRefreshToken(tokenHash: string): Promise<OAuthRefreshTokenRecord | null>;
  revokeRefreshToken(tokenHash: string): Promise<void>;

  close(): Promise<void>;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export class InMemoryOAuthStore implements OAuthStore {
  private readonly clients = new Map<string, OAuthClientRecord>();
  private readonly connections = new Map<string, JiraConnectionRecord>();
  private readonly authCodes = new Map<string, OAuthAuthCodeRecord>();
  private readonly refreshTokens = new Map<string, OAuthRefreshTokenRecord>();

  async upsertClient(client: Omit<OAuthClientRecord, 'created_at' | 'updated_at'>): Promise<void> {
    const now = new Date().toISOString();
    const existing = this.clients.get(client.client_id);
    this.clients.set(client.client_id, {
      ...client,
      redirect_uris: [...client.redirect_uris],
      created_at: existing?.created_at ?? now,
      updated_at: now,
    });
  }

  async getClient(clientId: string): Promise<OAuthClientRecord | null> {
    const row = this.clients.get(clientId);
    return row ? { ...row, redirect_uris: [...row.redirect_uris] } : null;
  }

  async upsertJiraConnection(
    conn: Omit<JiraConnectionRecord, 'created_at' | 'updated_at'>,
  ): Promise<void> {
    const now = new Date().toISOString();
    const existing = this.connections.get(conn.tenant_key);
    this.connections.set(conn.tenant_key, {
      ...conn,
      encrypted_credentials: Buffer.from(conn.encrypted_credentials),
      credential_iv: Buffer.from(conn.credential_iv),
      credential_tag: Buffer.from(conn.credential_tag),
      allowed_projects: [...conn.allowed_projects],
      key_version: conn.key_version ?? 'v1',
      created_at: existing?.created_at ?? now,
      updated_at: now,
    });
  }

  async getJiraConnection(tenantKey: string): Promise<JiraConnectionRecord | null> {
    const row = this.connections.get(tenantKey);
    if (!row) {
      return null;
    }
    return {
      ...row,
      encrypted_credentials: Buffer.from(row.encrypted_credentials),
      credential_iv: Buffer.from(row.credential_iv),
      credential_tag: Buffer.from(row.credential_tag),
      allowed_projects: [...row.allowed_projects],
      key_version: row.key_version ?? 'v1',
    };
  }

  async listJiraConnectionsByKeyVersion(
    keyVersion: string,
    limit: number,
  ): Promise<JiraConnectionRecord[]> {
    const out: JiraConnectionRecord[] = [];
    for (const row of this.connections.values()) {
      if ((row.key_version ?? 'v1') === keyVersion) {
        out.push({
          ...row,
          encrypted_credentials: Buffer.from(row.encrypted_credentials),
          credential_iv: Buffer.from(row.credential_iv),
          credential_tag: Buffer.from(row.credential_tag),
          allowed_projects: [...row.allowed_projects],
          key_version: row.key_version ?? 'v1',
        });
        if (out.length >= limit) {
          break;
        }
      }
    }
    return out;
  }

  async saveAuthCode(code: Omit<OAuthAuthCodeRecord, 'used_at'>): Promise<void> {
    this.authCodes.set(code.code_hash, { ...code, used_at: null });
  }

  async consumeAuthCode(codeHash: string): Promise<OAuthAuthCodeRecord | null> {
    const row = this.authCodes.get(codeHash);
    if (!row || row.used_at !== null) {
      return null;
    }
    if (Date.parse(row.expires_at) <= Date.now()) {
      return null;
    }
    const used: OAuthAuthCodeRecord = { ...row, used_at: new Date().toISOString() };
    this.authCodes.set(codeHash, used);
    return used;
  }

  async saveRefreshToken(token: Omit<OAuthRefreshTokenRecord, 'revoked_at'>): Promise<void> {
    this.refreshTokens.set(token.token_hash, { ...token, revoked_at: null });
  }

  async getRefreshToken(tokenHash: string): Promise<OAuthRefreshTokenRecord | null> {
    const row = this.refreshTokens.get(tokenHash);
    return row ? { ...row } : null;
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    const row = this.refreshTokens.get(tokenHash);
    if (row && row.revoked_at === null) {
      this.refreshTokens.set(tokenHash, { ...row, revoked_at: new Date().toISOString() });
    }
  }

  async close(): Promise<void> {
    // Nothing to release.
  }
}

export class PostgresOAuthStore implements OAuthStore {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async upsertClient(client: Omit<OAuthClientRecord, 'created_at' | 'updated_at'>): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO oauth_clients (
        client_id, client_type, client_name, redirect_uris, application_type, metadata_json, updated_at
      )
      VALUES ($1, $2, $3, $4::jsonb, $5, $6::jsonb, NOW())
      ON CONFLICT (client_id) DO UPDATE SET
        client_type = EXCLUDED.client_type,
        client_name = EXCLUDED.client_name,
        redirect_uris = EXCLUDED.redirect_uris,
        application_type = EXCLUDED.application_type,
        metadata_json = EXCLUDED.metadata_json,
        updated_at = NOW()
      `,
      [
        client.client_id,
        client.client_type,
        client.client_name,
        JSON.stringify(client.redirect_uris),
        client.application_type,
        client.metadata_json ? JSON.stringify(client.metadata_json) : null,
      ],
    );
  }

  async getClient(clientId: string): Promise<OAuthClientRecord | null> {
    const result = await this.pool.query<{
      client_id: string;
      client_type: 'dcr' | 'cimd';
      client_name: string;
      redirect_uris: string[];
      application_type: string;
      metadata_json: Record<string, unknown> | null;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `
      SELECT client_id, client_type, client_name, redirect_uris, application_type, metadata_json, created_at, updated_at
      FROM oauth_clients
      WHERE client_id = $1
      `,
      [clientId],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return {
      ...row,
      redirect_uris: Array.isArray(row.redirect_uris) ? row.redirect_uris : [],
      created_at: toIso(row.created_at) ?? new Date().toISOString(),
      updated_at: toIso(row.updated_at) ?? new Date().toISOString(),
    };
  }

  async upsertJiraConnection(
    conn: Omit<JiraConnectionRecord, 'created_at' | 'updated_at'>,
  ): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO jira_connections (
        tenant_key, auth_method, jira_base_url, jira_cloud_id, jira_account_email,
        encrypted_credentials, credential_iv, credential_tag, allowed_projects,
        token_expires_at, key_version, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::timestamptz, $11, NOW())
      ON CONFLICT (tenant_key) DO UPDATE SET
        auth_method = EXCLUDED.auth_method,
        jira_base_url = EXCLUDED.jira_base_url,
        jira_cloud_id = EXCLUDED.jira_cloud_id,
        jira_account_email = EXCLUDED.jira_account_email,
        encrypted_credentials = EXCLUDED.encrypted_credentials,
        credential_iv = EXCLUDED.credential_iv,
        credential_tag = EXCLUDED.credential_tag,
        allowed_projects = EXCLUDED.allowed_projects,
        token_expires_at = EXCLUDED.token_expires_at,
        key_version = EXCLUDED.key_version,
        updated_at = NOW()
      `,
      [
        conn.tenant_key,
        conn.auth_method,
        conn.jira_base_url,
        conn.jira_cloud_id,
        conn.jira_account_email,
        conn.encrypted_credentials,
        conn.credential_iv,
        conn.credential_tag,
        JSON.stringify(conn.allowed_projects),
        conn.token_expires_at,
        conn.key_version ?? 'v1',
      ],
    );
  }

  async getJiraConnection(tenantKey: string): Promise<JiraConnectionRecord | null> {
    const result = await this.pool.query<{
      tenant_key: string;
      auth_method: 'atlassian_3lo' | 'byok_vault';
      jira_base_url: string;
      jira_cloud_id: string | null;
      jira_account_email: string | null;
      encrypted_credentials: Buffer;
      credential_iv: Buffer;
      credential_tag: Buffer;
      allowed_projects: string[];
      token_expires_at: Date | string | null;
      key_version: string;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `
      SELECT
        tenant_key, auth_method, jira_base_url, jira_cloud_id, jira_account_email,
        encrypted_credentials, credential_iv, credential_tag, allowed_projects,
        token_expires_at, key_version, created_at, updated_at
      FROM jira_connections
      WHERE tenant_key = $1
      `,
      [tenantKey],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return {
      ...row,
      allowed_projects: Array.isArray(row.allowed_projects) ? row.allowed_projects : [],
      token_expires_at: toIso(row.token_expires_at),
      key_version: row.key_version ?? 'v1',
      created_at: toIso(row.created_at) ?? new Date().toISOString(),
      updated_at: toIso(row.updated_at) ?? new Date().toISOString(),
    };
  }

  async listJiraConnectionsByKeyVersion(
    keyVersion: string,
    limit: number,
  ): Promise<JiraConnectionRecord[]> {
    const result = await this.pool.query<{
      tenant_key: string;
      auth_method: 'atlassian_3lo' | 'byok_vault';
      jira_base_url: string;
      jira_cloud_id: string | null;
      jira_account_email: string | null;
      encrypted_credentials: Buffer;
      credential_iv: Buffer;
      credential_tag: Buffer;
      allowed_projects: string[];
      token_expires_at: Date | string | null;
      key_version: string;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `
      SELECT
        tenant_key, auth_method, jira_base_url, jira_cloud_id, jira_account_email,
        encrypted_credentials, credential_iv, credential_tag, allowed_projects,
        token_expires_at, key_version, created_at, updated_at
      FROM jira_connections
      WHERE key_version = $1
      ORDER BY updated_at ASC
      LIMIT $2
      `,
      [keyVersion, Math.max(1, Math.trunc(limit))],
    );
    return result.rows.map((row) => ({
      ...row,
      allowed_projects: Array.isArray(row.allowed_projects) ? row.allowed_projects : [],
      token_expires_at: toIso(row.token_expires_at),
      key_version: row.key_version ?? 'v1',
      created_at: toIso(row.created_at) ?? new Date().toISOString(),
      updated_at: toIso(row.updated_at) ?? new Date().toISOString(),
    }));
  }

  async saveAuthCode(code: Omit<OAuthAuthCodeRecord, 'used_at'>): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO oauth_authorization_codes (
        code_hash, client_id, tenant_key, redirect_uri, scope, resource,
        code_challenge, code_challenge_method, expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)
      `,
      [
        code.code_hash,
        code.client_id,
        code.tenant_key,
        code.redirect_uri,
        code.scope,
        code.resource,
        code.code_challenge,
        code.code_challenge_method,
        code.expires_at,
      ],
    );
  }

  async consumeAuthCode(codeHash: string): Promise<OAuthAuthCodeRecord | null> {
    const result = await this.pool.query<{
      code_hash: string;
      client_id: string;
      tenant_key: string;
      redirect_uri: string;
      scope: string;
      resource: string;
      code_challenge: string;
      code_challenge_method: 'S256';
      expires_at: Date | string;
      used_at: Date | string | null;
    }>(
      `
      UPDATE oauth_authorization_codes
      SET used_at = NOW()
      WHERE code_hash = $1 AND used_at IS NULL AND expires_at > NOW()
      RETURNING
        code_hash, client_id, tenant_key, redirect_uri, scope, resource,
        code_challenge, code_challenge_method, expires_at, used_at
      `,
      [codeHash],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return {
      ...row,
      expires_at: toIso(row.expires_at) ?? new Date().toISOString(),
      used_at: toIso(row.used_at),
    };
  }

  async saveRefreshToken(token: Omit<OAuthRefreshTokenRecord, 'revoked_at'>): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO oauth_refresh_tokens (
        token_hash, client_id, tenant_key, scope, resource, expires_at, rotated_from_hash
      )
      VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7)
      `,
      [
        token.token_hash,
        token.client_id,
        token.tenant_key,
        token.scope,
        token.resource,
        token.expires_at,
        token.rotated_from_hash,
      ],
    );
  }

  async getRefreshToken(tokenHash: string): Promise<OAuthRefreshTokenRecord | null> {
    const result = await this.pool.query<{
      token_hash: string;
      client_id: string;
      tenant_key: string;
      scope: string;
      resource: string;
      expires_at: Date | string;
      revoked_at: Date | string | null;
      rotated_from_hash: string | null;
    }>(
      `
      SELECT
        token_hash, client_id, tenant_key, scope, resource, expires_at, revoked_at, rotated_from_hash
      FROM oauth_refresh_tokens
      WHERE token_hash = $1
      `,
      [tokenHash],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return {
      ...row,
      expires_at: toIso(row.expires_at) ?? new Date().toISOString(),
      revoked_at: toIso(row.revoked_at),
    };
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    await this.pool.query(
      `
      UPDATE oauth_refresh_tokens
      SET revoked_at = COALESCE(revoked_at, NOW())
      WHERE token_hash = $1
      `,
      [tokenHash],
    );
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export function createOAuthStore(options: {
  databaseUrl?: string;
  useInMemory?: boolean;
}): OAuthStore {
  if (options.useInMemory) {
    return new InMemoryOAuthStore();
  }
  if (!options.databaseUrl || options.databaseUrl.trim().length === 0) {
    throw new Error('DATABASE_URL is required when useInMemory is false.');
  }
  return new PostgresOAuthStore(options.databaseUrl);
}
