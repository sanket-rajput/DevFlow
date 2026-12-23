import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import {
  DEV_142_READY,
  DEV_143_BLOCKED,
  InMemoryOAuthStore,
  InMemoryRepository,
} from '@devflow/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type EncryptionKeyring,
  JiraCredentialVault,
  decryptWithKeyring,
  encryptSecret,
  issueAccessToken,
  parseEncryptionKey,
} from '../auth/index.js';
import { BoundedTtlCache } from '../cache.js';
import { loadMcpConfig } from '../config.js';
import {
  LocalHashQueryEmbedder,
  handleExpandNeighbors,
  handleQueryJiraRag,
  handleRevealSeed,
  handleVerifyTicketReadiness,
} from '../tools/handlers.js';
import { createMcpHttpServer } from '../transports/http.js';

const ISSUER = 'https://devflow.project7.me';
const RESOURCE = `${ISSUER}/mcp`;
const JWT_SECRET = randomBytes(32).toString('hex');
const KEY_V1_HEX = randomBytes(32).toString('hex');
const KEY_V2_HEX = randomBytes(32).toString('hex');
const LEGACY_BEARER = 'legacy-scoped-token-99999';

function createBaseConfig(overrides: NodeJS.ProcessEnv = {}) {
  return loadMcpConfig({
    NODE_ENV: 'test',
    USE_IN_MEMORY_DB: 'true',
    OAUTH_ENABLED: 'true',
    BYOK_STRICT_MODE: 'true',
    PUBLIC_BASE_URL: ISSUER,
    OAUTH_JWT_SECRET: JWT_SECRET,
    CREDENTIAL_ENCRYPTION_KEY: KEY_V2_HEX,
    CREDENTIAL_ENCRYPTION_KEY_VERSION: 'v2',
    CREDENTIAL_ENCRYPTION_PREVIOUS_KEY: KEY_V1_HEX,
    CREDENTIAL_ENCRYPTION_PREVIOUS_KEY_VERSION: 'v1',
    MCP_BEARER_TOKEN: LEGACY_BEARER,
    LEGACY_BEARER_ALLOWED_SCOPES: 'jira:read',
    MCP_RATE_LIMIT_PER_MIN: '60',
    MCP_SSE_RATE_LIMIT_PER_MIN: '2',
    MCP_SSE_MAX_CONCURRENT_PER_TENANT: '1',
    MCP_EXPENSIVE_TOOL_RATE_LIMIT_PER_MIN: '2',
    MCP_EXPENSIVE_TOOL_MAX_CONCURRENCY: '2',
    OAUTH_REGISTER_RATE_LIMIT_PER_MIN: '20',
    OAUTH_AUTHORIZE_RATE_LIMIT_PER_MIN: '2',
    OAUTH_TOKEN_RATE_LIMIT_PER_MIN: '2',
    ALLOWED_PROJECTS: 'DEV',
    ALLOWED_GROUPS: 'backend',
    ...overrides,
  });
}

describe('Hardening: Zero-downtime AES-256-GCM key rotation', () => {
  it('decrypts v1 records using previous keyring entry and re-encrypts cleanly to v2', async () => {
    const keyV1 = parseEncryptionKey(KEY_V1_HEX);
    const keyV2 = parseEncryptionKey(KEY_V2_HEX);
    const store = new InMemoryOAuthStore();

    // Write under v1 vault
    const vaultV1 = new JiraCredentialVault(store, { current: { kid: 'v1', key: keyV1 } });
    await vaultV1.saveByokConnection({
      tenantKey: 'tenant:rot1',
      jiraBaseUrl: 'https://acme.atlassian.net',
      email: 'ops@acme.example',
      apiToken: 'TOKEN_V1_SECRET',
      allowedProjects: ['DEV'],
    });

    // Dual-key keyring v2 + fallback v1
    const keyring: EncryptionKeyring = {
      current: { kid: 'v2', key: keyV2 },
      previous: { kid: 'v1', key: keyV1 },
    };
    const vaultV2 = new JiraCredentialVault(store, keyring);

    // Active tenant decrypts seamlessly before rotation
    const before = await vaultV2.loadCredentials('tenant:rot1');
    expect(before?.apiToken).toBe('TOKEN_V1_SECRET');

    // Dry run reports candidate without mutating record
    const dryRun = await vaultV2.reencryptConnections({
      sourceKeyVersion: 'v1',
      batchSize: 10,
      dryRun: true,
    });
    expect(dryRun.scanned).toBe(1);
    expect(dryRun.reencrypted).toBe(1);
    expect(dryRun.failed).toBe(0);
    expect((await store.getJiraConnection('tenant:rot1'))?.key_version).toBe('v1');

    // Live apply re-encrypts to v2
    const applied = await vaultV2.reencryptConnections({
      sourceKeyVersion: 'v1',
      batchSize: 10,
      dryRun: false,
    });
    expect(applied.reencrypted).toBe(1);
    expect((await store.getJiraConnection('tenant:rot1'))?.key_version).toBe('v2');

    // Record now decrypts with v2 ONLY (v1 can be retired)
    const v2OnlyVault = new JiraCredentialVault(store, { current: { kid: 'v2', key: keyV2 } });
    const after = await v2OnlyVault.loadCredentials('tenant:rot1');
    expect(after?.apiToken).toBe('TOKEN_V1_SECRET');

    // Direct helper check confirms needsRotation flag
    const blob = encryptSecret('check', keyV1);
    const dec = decryptWithKeyring(blob.ciphertext, blob.iv, blob.tag, keyring, 'v1');
    expect(dec.needsRotation).toBe(true);
    expect(dec.usedKid).toBe('v1');
  });

  it('keeps corrupt rows untouched on sourceKeyVersion and terminates cleanly without looping', async () => {
    const keyV1 = parseEncryptionKey(KEY_V1_HEX);
    const keyV2 = parseEncryptionKey(KEY_V2_HEX);
    const store = new InMemoryOAuthStore();

    const vaultV1 = new JiraCredentialVault(store, { current: { kid: 'v1', key: keyV1 } });
    await vaultV1.saveByokConnection({
      tenantKey: 'tenant:good',
      jiraBaseUrl: 'https://good.atlassian.net',
      email: 'ok@acme.example',
      apiToken: 'GOOD_TOKEN',
      allowedProjects: ['DEV'],
    });
    // Insert an undecryptable row with tampered GCM auth tag under v1
    const badBlob = encryptSecret('bad', randomBytes(32));
    await store.upsertJiraConnection({
      tenant_key: 'tenant:corrupt',
      auth_method: 'byok_vault',
      jira_base_url: 'https://bad.atlassian.net',
      jira_cloud_id: null,
      jira_account_email: 'bad@acme.example',
      encrypted_credentials: badBlob.ciphertext,
      credential_iv: badBlob.iv,
      credential_tag: badBlob.tag,
      allowed_projects: ['DEV'],
      token_expires_at: null,
      key_version: 'v1',
    });

    const vaultV2 = new JiraCredentialVault(store, {
      current: { kid: 'v2', key: keyV2 },
      previous: { kid: 'v1', key: keyV1 },
    });

    const summary = await vaultV2.reencryptConnections({
      sourceKeyVersion: 'v1',
      batchSize: 10,
      dryRun: false,
    });
    expect(summary.scanned).toBe(2);
    expect(summary.reencrypted).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.failedTenants).toEqual(['tenant:corrupt']);
    expect((await store.getJiraConnection('tenant:good'))?.key_version).toBe('v2');
    expect((await store.getJiraConnection('tenant:corrupt'))?.key_version).toBe('v1');
  });
});

describe('Hardening: Strict audience binding, SSE limits, tiered quotas & legacy scopes', () => {
  const servers: Array<{ close: (cb: () => void) => void }> = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) {
        await new Promise<void>((resolve) => s.close(() => resolve()));
      }
    }
  });

  async function bootServer() {
    const repo = new InMemoryRepository();
    await repo.upsertProject({ project_key: 'DEV', name: 'DevFlow' });
    await repo.upsertProject({ project_key: 'FIN', name: 'Finance' });
    await repo.upsertIssue(DEV_142_READY);
    await repo.upsertIssue(DEV_143_BLOCKED);

    const embedder = new LocalHashQueryEmbedder(384);
    const chunkText = 'Reject requests missing X-Hub-Signature with HTTP 401.';
    const [vec] = await embedder.embedTexts([chunkText]);
    await repo.upsertChunks([
      {
        id: 'c-dev-142',
        issue_key: 'DEV-142',
        project_key: 'DEV',
        section: 'acceptance_criteria',
        source_id: 'ac-1',
        content: chunkText,
        content_hash: DEV_142_READY.content_hash,
        acl_groups: ['backend'],
        updated_at: DEV_142_READY.updated_at,
        embedding: vec ?? [],
      },
      {
        id: 'c-fin-1',
        issue_key: 'FIN-1',
        project_key: 'FIN',
        section: 'summary_description',
        source_id: 'd-1',
        content: chunkText,
        content_hash: DEV_142_READY.content_hash,
        acl_groups: ['payments'],
        updated_at: DEV_142_READY.updated_at,
        embedding: vec ?? [],
      },
    ]);

    const oauthStore = new InMemoryOAuthStore();
    const keyring: EncryptionKeyring = {
      current: { kid: 'v2', key: parseEncryptionKey(KEY_V2_HEX) },
      previous: { kid: 'v1', key: parseEncryptionKey(KEY_V1_HEX) },
    };
    const vault = new JiraCredentialVault(oauthStore, keyring);
    await vault.saveByokConnection({
      tenantKey: 'tenant:team-a',
      jiraBaseUrl: 'https://acme.atlassian.net',
      email: 'a@acme.example',
      apiToken: 'tok-a',
      allowedProjects: ['DEV'],
    });

    const config = createBaseConfig();
    const server = createMcpHttpServer({ config, repo, embedder, oauthStore, vault });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    servers.push(server);

    return { baseUrl: `http://127.0.0.1:${port}`, repo, embedder, oauthStore, vault };
  }

  it('rejects wrong aud and missing aud on both POST /mcp and GET /mcp SSE requests', async () => {
    const { baseUrl } = await bootServer();

    const wrongAud = issueAccessToken({
      secret: JWT_SECRET,
      issuer: ISSUER,
      audience: 'https://other-service.example/mcp',
      tenantKey: 'tenant:team-a',
      clientId: 'c1',
      scope: 'jira:read',
      ttlSeconds: 300,
    }).token;

    // Missing aud token crafted manually with empty aud
    const missingAud = issueAccessToken({
      secret: JWT_SECRET,
      issuer: ISSUER,
      audience: '',
      tenantKey: 'tenant:team-a',
      clientId: 'c1',
      scope: 'jira:read',
      ttlSeconds: 300,
    }).token;

    for (const badToken of [wrongAud, missingAud]) {
      const postRes = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${badToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      expect(postRes.status).toBe(401);

      const getSseRes = await fetch(`${baseUrl}/mcp`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${badToken}`,
          Accept: 'text/event-stream',
        },
      });
      expect(getSseRes.status).toBe(401);
    }
  });

  it('enforces explicit LEGACY_BEARER_ALLOWED_SCOPES on legacy MCP_BEARER_TOKEN callers', async () => {
    const { baseUrl } = await bootServer();
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${LEGACY_BEARER}`,
        'X-Jira-Base-Url': 'https://acme.atlassian.net',
        'X-Jira-Email': 'a@acme.example',
        'X-Jira-Api-Token': 'tok',
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'record_agent_memory',
          arguments: {
            issue_key: 'DEV-142',
            project_key: 'DEV',
            kind: 'DECISION',
            summary: 'Must be blocked because legacy default scope is jira:read only',
          },
        },
      }),
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('www-authenticate')).toContain('error="insufficient_scope"');
  });

  it('hard-disables MCP_BEARER_TOKEN when ALLOW_LEGACY_BEARER=false', async () => {
    const repo = new InMemoryRepository();
    await repo.upsertProject({ project_key: 'DEV', name: 'DevFlow' });
    const oauthStore = new InMemoryOAuthStore();
    const vault = new JiraCredentialVault(oauthStore, {
      current: { kid: 'v2', key: parseEncryptionKey(KEY_V2_HEX) },
    });
    const server = createMcpHttpServer({
      config: createBaseConfig({ ALLOW_LEGACY_BEARER: 'false' }),
      repo,
      embedder: new LocalHashQueryEmbedder(384),
      oauthStore,
      vault,
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    servers.push(server);

    const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${LEGACY_BEARER}`,
        'X-Jira-Base-Url': 'https://acme.atlassian.net',
        'X-Jira-Email': 'a@acme.example',
        'X-Jira-Api-Token': 'tok',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('resource_metadata=');
  });

  it('enforces separate rate-limit buckets for expensive tools and auth endpoints', async () => {
    const { baseUrl } = await bootServer();
    const validToken = issueAccessToken({
      secret: JWT_SECRET,
      issuer: ISSUER,
      audience: RESOURCE,
      tenantKey: 'tenant:team-a',
      clientId: 'c1',
      scope: 'jira:read',
      ttlSeconds: 300,
    }).token;

    // Expensive tool limit is 2/min while baseline is 60/min -> 3rd call hits 429 bucket=expensive_tools
    const callSeed = () =>
      fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${validToken}`,
          Accept: 'application/json, text/event-stream',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'reveal_seed', arguments: { issue_key: 'DEV-142' } },
        }),
      });

    const first = await callSeed();
    expect(first.status).toBe(200);
    expect(first.headers.get('x-ratelimit-limit')).toBe('60');
    expect(first.headers.get('x-ratelimit-remaining')).toBe('59');
    expect(first.headers.get('x-ratelimit-reset')).toBeTruthy();
    expect((await callSeed()).status).toBe(200);
    const third = await callSeed();
    expect(third.status).toBe(429);
    expect(third.headers.get('retry-after')).toBeTruthy();
    expect(third.headers.get('x-ratelimit-limit')).toBe('2');
    expect(third.headers.get('x-ratelimit-remaining')).toBe('0');
    expect(third.headers.get('x-ratelimit-reset')).toBeTruthy();
    const body = (await third.json()) as { bucket: string };
    expect(body.bucket).toBe('expensive_tools');

    // Non-canonical resource rejected at /oauth/authorize
    const badAuth = await fetch(
      `${baseUrl}/oauth/authorize?client_id=x&redirect_uri=https://claude.ai/cb&resource=https://evil.example/mcp`,
    );
    expect(badAuth.status).toBe(400);
    const badAuthJson = (await badAuth.json()) as { error: string };
    expect(badAuthJson.error).toBe('invalid_target');

    // Separate /oauth/authorize rate limit (2/min)
    await fetch(`${baseUrl}/oauth/authorize`);
    const rateLimitedAuth = await fetch(`${baseUrl}/oauth/authorize`);
    expect(rateLimitedAuth.status).toBe(429);
    expect(rateLimitedAuth.headers.get('retry-after')).toBeTruthy();

    // Separate SSE GET /mcp rate limit (2/min) even while baseline has plenty of quota left
    const callSse = () =>
      fetch(`${baseUrl}/mcp`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${validToken}`,
          Accept: 'text/event-stream',
        },
        signal: AbortSignal.timeout(500),
      }).catch(() => null);

    await callSse();
    await callSse();
    const sseLimited = await fetch(`${baseUrl}/mcp`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${validToken}`,
        Accept: 'text/event-stream',
      },
    });
    expect(sseLimited.status).toBe(429);
    expect(sseLimited.headers.get('retry-after')).toBeTruthy();
    const sseJson = (await sseLimited.json()) as { bucket: string };
    expect(sseJson.bucket).toBe('sse');
  });

  it('caps expand_neighbors with truncated flag and attaches stale_memory_count + data_boundary to RAG', async () => {
    const { repo, embedder } = await bootServer();

    // Add 3 linked issues & mark a memory edge STALE_REVIEW
    await repo.recordMemoryNode({
      id: 'mem-1',
      issue_key: 'DEV-142',
      project_key: 'DEV',
      kind: 'DECISION',
      summary: 'Verify raw webhook HMAC',
      file_refs: ['apps/worker/src/a.ts', 'apps/worker/src/b.ts', 'apps/worker/src/c.ts'],
      acl_groups: ['backend'],
    });
    const flipped = await repo.markMemoryEdgesStaleForIssue('DEV-142');
    expect(flipped).toBeGreaterThan(0);

    const readinessCache = new BoundedTtlCache<
      Awaited<ReturnType<typeof handleVerifyTicketReadiness>>
    >(15_000);
    const frontierCache = new BoundedTtlCache<
      Awaited<ReturnType<typeof handleRevealSeed>>['frontier']
    >(15_000);

    const ctx = {
      repo,
      embedder,
      scope: { allowed_projects: ['DEV'], allowed_groups: ['backend'] },
      defaultMinScore: 0.1,
      defaultTopK: 5,
      maxContextChars: 4000,
      maxNeighborNodes: 2,
      tenantKey: 'tenant:team-a',
      readinessCache,
      frontierCache,
    };

    // Truncation check on expand_neighbors
    const expanded = await handleExpandNeighbors(ctx, { node_id: 'mem-1', max_depth: 2 });
    expect(expanded.truncated).toBe(true);
    expect(expanded.total_available).toBeGreaterThan(2);
    expect(expanded.neighbors.length).toBeLessThanOrEqual(2);
    expect(expanded.data_boundary).toBe('untrusted_jira_data');

    // Cross-tenant isolation: DEV-scoped caller cannot retrieve FIN-1 even with identical embedding
    const rag = await handleQueryJiraRag(ctx, {
      question: 'Reject requests missing X-Hub-Signature with HTTP 401.',
      min_score: 0.1,
    });
    expect(rag.status).toBe('OK');
    if (rag.status === 'OK') {
      expect(rag.chunks.every((c) => c.project_key === 'DEV')).toBe(true);
      expect(rag.citations[0]?.stale_memory_count).toBeGreaterThan(0);
      expect(rag.citations[0]?.last_synced_at).toBeTruthy();
      expect(rag.metadata?.data_boundary).toBe('untrusted_jira_data');
      expect(rag.metadata?.raw_quote_delimited).toBe(true);
    }

    // reveal_seed separates raw quotes from summary fields
    const seed = await handleRevealSeed(ctx, { issue_key: 'DEV-142' });
    expect(seed.data_boundary.raw_quote_delimited).toBe(true);
    expect(seed.data_boundary.raw_quote_fields).toContain('contract.description_clean');
    expect(seed.frontier.stale_memory_count).toBeGreaterThan(0);

    // Readiness cache hit
    const r1 = await handleVerifyTicketReadiness(ctx, { issue_key: 'DEV-142' });
    const r2 = await handleVerifyTicketReadiness(ctx, { issue_key: 'DEV-142' });
    expect(r1).toEqual(r2);
    expect(readinessCache.size).toBe(1);
  });
});
