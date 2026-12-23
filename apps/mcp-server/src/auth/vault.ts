import type { OAuthStore } from '@devflow/shared';
import { type EncryptionKeyring, decryptWithKeyring, encryptSecret } from './crypto.js';

export interface StoredByokPayload {
  type: 'byok_vault';
  email: string;
  api_token: string;
}

export interface StoredAtlassian3loPayload {
  type: 'atlassian_3lo';
  access_token: string;
  refresh_token: string | null;
}

export type StoredJiraCredentialPayload = StoredByokPayload | StoredAtlassian3loPayload;

export interface ResolvedVaultCredentials {
  tenantKey: string;
  authMethod: 'atlassian_3lo' | 'byok_vault';
  jiraBaseUrl: string;
  jiraCloudId: string | null;
  email: string | null;
  apiToken: string | null;
  accessToken: string | null;
  allowedProjects: string[];
}

export interface AtlassianRefreshConfig {
  clientId: string;
  clientSecret: string;
  fetchFn?: typeof fetch;
}

export interface ReencryptSummary {
  dryRun: boolean;
  sourceKeyVersion: string;
  targetKeyVersion: string;
  scanned: number;
  reencrypted: number;
  failed: number;
  failedTenants: string[];
}

export class JiraCredentialVault {
  private readonly keyring: EncryptionKeyring;

  constructor(
    private readonly store: OAuthStore,
    encryptionKeyOrKeyring: Buffer | EncryptionKeyring,
    private readonly atlassian?: AtlassianRefreshConfig,
  ) {
    this.keyring = Buffer.isBuffer(encryptionKeyOrKeyring)
      ? { current: { kid: 'v1', key: encryptionKeyOrKeyring } }
      : encryptionKeyOrKeyring;
  }

  getCurrentKeyVersion(): string {
    return this.keyring.current.kid;
  }

  async saveByokConnection(params: {
    tenantKey: string;
    jiraBaseUrl: string;
    email: string;
    apiToken: string;
    allowedProjects: string[];
  }): Promise<void> {
    const payload: StoredByokPayload = {
      type: 'byok_vault',
      email: params.email,
      api_token: params.apiToken,
    };
    const encrypted = encryptSecret(JSON.stringify(payload), this.keyring.current.key);
    await this.store.upsertJiraConnection({
      tenant_key: params.tenantKey,
      auth_method: 'byok_vault',
      jira_base_url: params.jiraBaseUrl.replace(/\/+$/, ''),
      jira_cloud_id: null,
      jira_account_email: params.email,
      encrypted_credentials: encrypted.ciphertext,
      credential_iv: encrypted.iv,
      credential_tag: encrypted.tag,
      allowed_projects: params.allowedProjects,
      token_expires_at: null,
      key_version: this.keyring.current.kid,
    });
  }

  async saveAtlassian3loConnection(params: {
    tenantKey: string;
    jiraBaseUrl: string;
    jiraCloudId: string;
    accessToken: string;
    refreshToken: string | null;
    expiresInSeconds: number;
    allowedProjects: string[];
  }): Promise<void> {
    const payload: StoredAtlassian3loPayload = {
      type: 'atlassian_3lo',
      access_token: params.accessToken,
      refresh_token: params.refreshToken,
    };
    const encrypted = encryptSecret(JSON.stringify(payload), this.keyring.current.key);
    const expiresAt = new Date(Date.now() + params.expiresInSeconds * 1000).toISOString();
    await this.store.upsertJiraConnection({
      tenant_key: params.tenantKey,
      auth_method: 'atlassian_3lo',
      jira_base_url: params.jiraBaseUrl.replace(/\/+$/, ''),
      jira_cloud_id: params.jiraCloudId,
      jira_account_email: null,
      encrypted_credentials: encrypted.ciphertext,
      credential_iv: encrypted.iv,
      credential_tag: encrypted.tag,
      allowed_projects: params.allowedProjects,
      token_expires_at: expiresAt,
      key_version: this.keyring.current.kid,
    });
  }

  /**
   * Loads and decrypts Jira credentials for a tenant using keyring fallback
   * (`current` + `previous`), auto-refreshing Atlassian 3LO access tokens
   * when expiring within 2 minutes.
   */
  async loadCredentials(tenantKey: string): Promise<ResolvedVaultCredentials | null> {
    const record = await this.store.getJiraConnection(tenantKey);
    if (!record) {
      return null;
    }

    const { plaintext } = decryptWithKeyring(
      record.encrypted_credentials,
      record.credential_iv,
      record.credential_tag,
      this.keyring,
      record.key_version,
    );
    const payload = JSON.parse(plaintext) as StoredJiraCredentialPayload;

    if (payload.type === 'byok_vault') {
      return {
        tenantKey: record.tenant_key,
        authMethod: 'byok_vault',
        jiraBaseUrl: record.jira_base_url,
        jiraCloudId: null,
        email: payload.email,
        apiToken: payload.api_token,
        accessToken: null,
        allowedProjects: record.allowed_projects,
      };
    }

    // Atlassian 3LO auto-refresh when within 2 minutes of expiration
    let accessToken = payload.access_token;
    const refreshWithinMs = 2 * 60 * 1000;
    const expiresMs = record.token_expires_at ? Date.parse(record.token_expires_at) : Infinity;

    if (
      payload.refresh_token &&
      expiresMs - Date.now() <= refreshWithinMs &&
      this.atlassian?.clientId &&
      this.atlassian.clientSecret
    ) {
      const fetchFn = this.atlassian.fetchFn ?? fetch;
      const refreshRes = await fetchFn('https://auth.atlassian.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'refresh_token',
          client_id: this.atlassian.clientId,
          client_secret: this.atlassian.clientSecret,
          refresh_token: payload.refresh_token,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (refreshRes.ok) {
        const refreshed = (await refreshRes.json()) as {
          access_token: string;
          refresh_token?: string;
          expires_in?: number;
        };
        accessToken = refreshed.access_token;
        await this.saveAtlassian3loConnection({
          tenantKey: record.tenant_key,
          jiraBaseUrl: record.jira_base_url,
          jiraCloudId: record.jira_cloud_id ?? '',
          accessToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token ?? payload.refresh_token,
          expiresInSeconds: refreshed.expires_in ?? 3600,
          allowedProjects: record.allowed_projects,
        });
      }
    }

    return {
      tenantKey: record.tenant_key,
      authMethod: 'atlassian_3lo',
      jiraBaseUrl: record.jira_base_url,
      jiraCloudId: record.jira_cloud_id,
      email: null,
      apiToken: null,
      accessToken,
      allowedProjects: record.allowed_projects,
    };
  }

  /**
   * Batched dry-run or live re-encryption from `sourceKeyVersion` to `keyring.current.kid`.
   * Zero-downtime safe: active tenants continue decrypting via keyring fallback during rollout.
   * Per-row atomic: each row gets a fresh 96-bit random IV and 128-bit GCM auth tag. If a row
   * fails decryption or update, that row remains untouched on `sourceKeyVersion`, is recorded
   * in `failedTenants`, and is skipped on subsequent passes so the batch loop always terminates.
   * Note: this is per-row atomic rather than a single multi-row DB transaction.
   */
  async reencryptConnections(options: {
    sourceKeyVersion?: string;
    batchSize?: number;
    dryRun?: boolean;
  }): Promise<ReencryptSummary> {
    const sourceKeyVersion = options.sourceKeyVersion ?? this.keyring.previous?.kid ?? 'v1';
    const targetKeyVersion = this.keyring.current.kid;
    const batchSize = Math.max(1, Math.trunc(options.batchSize ?? 100));
    const dryRun = options.dryRun ?? true;

    const summary: ReencryptSummary = {
      dryRun,
      sourceKeyVersion,
      targetKeyVersion,
      scanned: 0,
      reencrypted: 0,
      failed: 0,
      failedTenants: [],
    };

    if (!this.store.listJiraConnectionsByKeyVersion) {
      throw new Error('OAuthStore does not support listJiraConnectionsByKeyVersion.');
    }

    if (sourceKeyVersion === targetKeyVersion) {
      return summary;
    }

    const attemptedTenants = new Set<string>();

    while (true) {
      const batch = await this.store.listJiraConnectionsByKeyVersion(sourceKeyVersion, batchSize);
      const pending = batch.filter((record) => !attemptedTenants.has(record.tenant_key));
      if (pending.length === 0) {
        break;
      }

      let passReencrypted = 0;

      for (const record of pending) {
        attemptedTenants.add(record.tenant_key);
        summary.scanned += 1;
        try {
          const { plaintext } = decryptWithKeyring(
            record.encrypted_credentials,
            record.credential_iv,
            record.credential_tag,
            this.keyring,
            record.key_version,
          );
          if (!dryRun) {
            const encrypted = encryptSecret(plaintext, this.keyring.current.key);
            await this.store.upsertJiraConnection({
              tenant_key: record.tenant_key,
              auth_method: record.auth_method,
              jira_base_url: record.jira_base_url,
              jira_cloud_id: record.jira_cloud_id,
              jira_account_email: record.jira_account_email,
              encrypted_credentials: encrypted.ciphertext,
              credential_iv: encrypted.iv,
              credential_tag: encrypted.tag,
              allowed_projects: record.allowed_projects,
              token_expires_at: record.token_expires_at,
              key_version: targetKeyVersion,
            });
          }
          summary.reencrypted += 1;
          passReencrypted += 1;
        } catch {
          summary.failed += 1;
          summary.failedTenants.push(record.tenant_key);
        }
      }

      if (dryRun || batch.length < batchSize || passReencrypted === 0) {
        break;
      }
    }

    return summary;
  }
}
