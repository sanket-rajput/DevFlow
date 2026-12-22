import type { OAuthStore } from '@devflow/shared';
import { decryptSecret, encryptSecret } from './crypto.js';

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

export class JiraCredentialVault {
  constructor(
    private readonly store: OAuthStore,
    private readonly encryptionKey: Buffer,
    private readonly atlassian?: AtlassianRefreshConfig,
  ) {}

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
    const encrypted = encryptSecret(JSON.stringify(payload), this.encryptionKey);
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
    const encrypted = encryptSecret(JSON.stringify(payload), this.encryptionKey);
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
    });
  }

  /**
   * Loads and decrypts Jira credentials for a tenant, auto-refreshing Atlassian 3LO
   * access tokens when expiring within 2 minutes.
   */
  async loadCredentials(tenantKey: string): Promise<ResolvedVaultCredentials | null> {
    const record = await this.store.getJiraConnection(tenantKey);
    if (!record) {
      return null;
    }

    const decrypted = decryptSecret(
      record.encrypted_credentials,
      record.credential_iv,
      record.credential_tag,
      this.encryptionKey,
    );
    const payload = JSON.parse(decrypted) as StoredJiraCredentialPayload;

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
}
