import { DEV_142_READY, InMemoryRepository } from '@devflow/shared';
import { describe, expect, it } from 'vitest';
import { deriveTenantKey, resolveByokCredentials } from '../byok.js';
import { loadMcpConfig } from '../config.js';
import {
  LocalHashQueryEmbedder,
  handleConnectJiraCheck,
  handleExpandNeighbors,
  handleListBlockers,
  handleQueryJiraRag,
  handleRecordAgentMemory,
  handleRevealSeed,
  handleVerifyTicketReadiness,
} from '../tools/handlers.js';

describe('BYOK credential resolution & onboarding guard', () => {
  it('resolves BYOK headers and derives deterministic non-PII tenant keys', () => {
    const config = loadMcpConfig({ BYOK_STRICT_MODE: 'true', USE_IN_MEMORY_DB: 'true' });
    const resA = resolveByokCredentials({
      config,
      headers: {
        'x-jira-base-url': 'https://team-alpha.atlassian.net/',
        'x-jira-email': 'alice@alpha.example',
        'x-jira-api-token': 'super-secret-token-alpha',
      },
    });
    const resB = resolveByokCredentials({
      config,
      headers: {
        'x-jira-base-url': 'https://team-beta.atlassian.net',
        'x-jira-email': 'bob@beta.example',
        'x-jira-api-token': 'super-secret-token-beta',
      },
    });

    expect(resA.ok).toBe(true);
    expect(resB.ok).toBe(true);
    if (resA.ok && resB.ok) {
      expect(resA.credentials.source).toBe('headers');
      expect(resA.credentials.baseUrl).toBe('https://team-alpha.atlassian.net');
      expect(resA.tenantKey).toMatch(/^tenant:[a-f0-9]{16}$/);
      expect(resA.tenantKey).not.toBe(resB.tenantKey);
      expect(resA.tenantKey).not.toContain('alpha');
      expect(resA.tenantKey).not.toContain('super-secret-token');
      expect(resA.tenantKey).toBe(deriveTenantKey('https://team-alpha.atlassian.net'));
    }
  });

  it('ignores server env fallback when BYOK_STRICT_MODE=true and returns guidance without leaking secrets', () => {
    const config = loadMcpConfig({
      BYOK_STRICT_MODE: 'true',
      USE_IN_MEMORY_DB: 'true',
      JIRA_SITE_URL: 'https://server-fallback.atlassian.net',
      JIRA_EMAIL: 'bot@server.example',
      JIRA_API_TOKEN: 'DO_NOT_LEAK_ENV_TOKEN',
    });

    const missing = resolveByokCredentials({ config, headers: {} });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.missing).toEqual(['X-Jira-Base-Url', 'X-Jira-Email', 'X-Jira-Api-Token']);
      expect(missing.guidance).toContain('X-Jira-Api-Token');
      expect(missing.guidance).not.toContain('DO_NOT_LEAK_ENV_TOKEN');
      expect(missing.guidance).not.toContain('bot@server.example');
    }
  });

  it('allows env fallback when BYOK_STRICT_MODE=false', () => {
    const config = loadMcpConfig({
      BYOK_STRICT_MODE: 'false',
      USE_IN_MEMORY_DB: 'true',
      JIRA_SITE_URL: 'https://local.atlassian.net',
      JIRA_EMAIL: 'dev@local.example',
      JIRA_API_TOKEN: 'local-token',
    });

    const resolved = resolveByokCredentials({ config, headers: {} });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.credentials.source).toBe('env');
    }
  });

  it('blocks all 6 Jira-backed tools with actionable guidance when BYOK credentials are missing', async () => {
    const repo = new InMemoryRepository();
    await repo.upsertProject({ project_key: 'DEV', name: 'DevFlow' });
    await repo.upsertIssue(DEV_142_READY);

    const ctx = {
      repo,
      embedder: new LocalHashQueryEmbedder(384),
      scope: { allowed_projects: ['DEV'], allowed_groups: ['backend'] },
      defaultMinScore: 0.45,
      defaultTopK: 6,
      maxContextChars: 4000,
      byok: {
        ok: false as const,
        missing: ['X-Jira-Api-Token'],
        guidance: 'Configure your Jira API token first via X-Jira-Api-Token.',
      },
    };

    const status = handleConnectJiraCheck(ctx);
    expect(status.configured).toBe(false);
    expect(status.missing).toEqual(['X-Jira-Api-Token']);

    await expect(handleRevealSeed(ctx, { issue_key: 'DEV-142' })).rejects.toThrow(
      'X-Jira-Api-Token',
    );
    await expect(handleVerifyTicketReadiness(ctx, { issue_key: 'DEV-142' })).rejects.toThrow(
      'X-Jira-Api-Token',
    );
    await expect(handleExpandNeighbors(ctx, { node_id: 'DEV-142' })).rejects.toThrow(
      'X-Jira-Api-Token',
    );
    await expect(handleQueryJiraRag(ctx, { question: 'HMAC signature?' })).rejects.toThrow(
      'X-Jira-Api-Token',
    );
    await expect(
      handleRecordAgentMemory(ctx, {
        issue_key: 'DEV-142',
        project_key: 'DEV',
        kind: 'DECISION',
        summary: 'Test',
      }),
    ).rejects.toThrow('X-Jira-Api-Token');
    await expect(handleListBlockers(ctx, { issue_key: 'DEV-142' })).rejects.toThrow(
      'X-Jira-Api-Token',
    );
  });
});
