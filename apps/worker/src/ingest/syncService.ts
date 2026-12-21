import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  type DevFlowRepository,
  type IssueLink,
  type IssueLinkType,
  type TicketContract,
  type UpsertChunkInput,
  computeContentHash,
} from '@devflow/shared';
import { z } from 'zod';
import {
  type EpicContextInput,
  type JiraCommentInput,
  buildChunkCandidates,
  diffChunks,
} from './chunker.js';
import type { Embedder } from './embedder.js';
import { type JiraClient, type RawJiraIssue, RawJiraIssueSchema } from './jiraClient.js';
import { extractContractFields, sanitizeUntrustedText } from './sanitizer.js';

export const JiraWebhookPayloadSchema = z.object({
  webhookEvent: z.string().min(1),
  timestamp: z.number().optional(),
  issue: RawJiraIssueSchema,
});

export type JiraWebhookPayload = z.infer<typeof JiraWebhookPayloadSchema>;

export interface NormalizedJiraIssue {
  projectName: string;
  contract: TicketContract;
  links: IssueLink[];
  descriptionCleanRaw: string;
  comments: JiraCommentInput[];
  strippedInjectionPatterns: string[];
}

export interface SyncIssueResult {
  issue_key: string;
  content_changed: boolean;
  stale_edges_marked: number;
  chunks_embedded: number;
  chunks_skipped: number;
}

export interface WebhookHandleResult {
  accepted: boolean;
  duplicate: boolean;
  syncResult: SyncIssueResult | null;
}

export function verifyWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!signatureHeader || signatureHeader.trim().length === 0 || secret.length === 0) {
    return false;
  }

  const trimmed = signatureHeader.trim();
  const hexDigest = trimmed.startsWith('sha256=') ? trimmed.slice(7) : trimmed;
  if (!/^[a-f0-9]{64}$/i.test(hexDigest)) {
    return false;
  }

  const expectedHex = createHmac('sha256', secret).update(rawBody).digest('hex');
  const providedBuf = Buffer.from(hexDigest.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'hex');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}

function mapJiraLinkType(
  rawLinkType: string,
  direction: 'inward' | 'outward',
): IssueLinkType | null {
  const normalized = rawLinkType.trim().toLowerCase();
  if (normalized.includes('block')) {
    return direction === 'inward' ? 'is_blocked_by' : 'blocks';
  }
  if (normalized.includes('relat')) {
    return 'relates_to';
  }
  return null;
}

function deriveAclGroups(issue: RawJiraIssue): string[] {
  const groups = new Set<string>();
  const securityName = issue.fields.security?.name;
  if (securityName && securityName.trim().length > 0) {
    groups.add(securityName.trim().toLowerCase().replaceAll(/\s+/g, '-'));
  }
  for (const label of issue.fields.labels ?? []) {
    if (label.startsWith('acl:')) {
      const group = label.slice(4).trim().toLowerCase();
      if (group.length > 0) {
        groups.add(group);
      }
    }
  }
  return [...groups].sort();
}

function normalizeIsoTimestamp(value: string | undefined): string {
  if (!value) {
    return new Date().toISOString();
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return new Date().toISOString();
  }
  return new Date(parsed).toISOString();
}

export function normalizeJiraIssue(issue: RawJiraIssue): NormalizedJiraIssue {
  const sanitizedDesc = sanitizeUntrustedText(issue.fields.description);
  const epicKey = issue.fields.parent?.key ?? null;
  const extracted = extractContractFields(sanitizedDesc.sanitized, issue.fields.summary, epicKey);
  const strippedPatterns = [...sanitizedDesc.strippedPatterns];

  const links: IssueLink[] = [];
  if (epicKey) {
    links.push({
      source_key: issue.key,
      target_key: epicKey,
      link_type: 'parent_epic',
    });
  }

  for (const rawLink of issue.fields.issuelinks ?? []) {
    if (rawLink.inwardIssue) {
      const linkType = mapJiraLinkType(rawLink.type.name, 'inward');
      if (linkType) {
        links.push({
          source_key: issue.key,
          target_key: rawLink.inwardIssue.key,
          link_type: linkType,
          target_status: rawLink.inwardIssue.fields?.status?.name,
        });
      }
    }
    if (rawLink.outwardIssue) {
      const linkType = mapJiraLinkType(rawLink.type.name, 'outward');
      if (linkType) {
        links.push({
          source_key: issue.key,
          target_key: rawLink.outwardIssue.key,
          link_type: linkType,
          target_status: rawLink.outwardIssue.fields?.status?.name,
        });
      }
    }
  }

  const blockers = links.filter((link) => link.link_type === 'is_blocked_by');
  const aclGroups = deriveAclGroups(issue);
  const updatedAt = normalizeIsoTimestamp(issue.fields.updated);

  const contractBase = {
    issue_key: issue.key,
    project_key: issue.fields.project.key,
    epic_key: epicKey,
    status: issue.fields.status?.name ?? 'To Do',
    priority: issue.fields.priority?.name ?? null,
    summary: issue.fields.summary.trim() || issue.key,
    description_clean: sanitizedDesc.wrapped,
    acceptance_criteria: extracted.acceptance_criteria,
    constraints: extracted.constraints,
    blockers,
    missing_fields: extracted.missing_fields,
    updated_at: updatedAt,
    acl_groups: aclGroups,
    untrusted_content_wrapped: true,
  };

  const contentHash = computeContentHash({
    issue_key: contractBase.issue_key,
    project_key: contractBase.project_key,
    epic_key: contractBase.epic_key,
    status: contractBase.status,
    priority: contractBase.priority,
    summary: contractBase.summary,
    description_clean: contractBase.description_clean,
    acceptance_criteria: contractBase.acceptance_criteria,
    constraints: contractBase.constraints,
    blockers: contractBase.blockers,
    missing_fields: contractBase.missing_fields,
    acl_groups: contractBase.acl_groups,
  });

  const comments: JiraCommentInput[] = (issue.fields.comment?.comments ?? []).map((comment) => {
    const sanitizedComment = sanitizeUntrustedText(comment.body);
    strippedPatterns.push(...sanitizedComment.strippedPatterns);
    return {
      id: comment.id,
      bodyClean: sanitizedComment.wrapped,
      updatedAt: normalizeIsoTimestamp(comment.updated ?? comment.created ?? issue.fields.updated),
    };
  });

  return {
    projectName: issue.fields.project.name ?? issue.fields.project.key,
    contract: {
      ...contractBase,
      content_hash: contentHash,
    },
    links,
    descriptionCleanRaw: sanitizedDesc.sanitized,
    comments,
    strippedInjectionPatterns: [...new Set(strippedPatterns)],
  };
}

export class JiraSyncService {
  private readonly repo: DevFlowRepository;
  private readonly embedder: Embedder;
  private readonly jiraClient: JiraClient | null;
  private readonly knownContentHashes = new Map<string, string>();
  private readonly knownChunkHashes = new Map<string, string>();
  private lastSyncedAt: string | null = null;
  private hydrated = false;

  constructor(params: {
    repo: DevFlowRepository;
    embedder: Embedder;
    jiraClient?: JiraClient | null;
  }) {
    this.repo = params.repo;
    this.embedder = params.embedder;
    this.jiraClient = params.jiraClient ?? null;
  }

  /**
   * Hydrates in-memory content/chunk hash caches from the repository (Postgres or InMemory)
   * so worker restarts do not trigger full re-embedding of unchanged chunks.
   */
  async hydrateCaches(): Promise<{ issues: number; chunks: number }> {
    const [issueHashes, chunkHashes] = await Promise.all([
      this.repo.listIssueContentHashes(),
      this.repo.listChunkContentHashes(),
    ]);
    this.knownContentHashes.clear();
    for (const [key, hash] of issueHashes.entries()) {
      this.knownContentHashes.set(key, hash);
    }
    this.knownChunkHashes.clear();
    for (const [key, hash] of chunkHashes.entries()) {
      this.knownChunkHashes.set(key, hash);
    }
    this.hydrated = true;
    return { issues: this.knownContentHashes.size, chunks: this.knownChunkHashes.size };
  }

  getRepository(): DevFlowRepository {
    return this.repo;
  }

  getEmbedder(): Embedder {
    return this.embedder;
  }

  getJiraClient(): JiraClient | null {
    return this.jiraClient;
  }

  getSyncWatermark(): string | null {
    return this.lastSyncedAt;
  }

  getCachedCounts(): { issues: number; chunks: number; hydrated: boolean } {
    return {
      issues: this.knownContentHashes.size,
      chunks: this.knownChunkHashes.size,
      hydrated: this.hydrated,
    };
  }

  getEmbedderInfo(): { model: string; dimension: number } {
    return {
      model: this.embedder.modelName,
      dimension: this.embedder.dimension,
    };
  }

  async syncIssue(
    rawIssue: RawJiraIssue,
    epicContext: EpicContextInput | null = null,
  ): Promise<SyncIssueResult> {
    const normalized = normalizeJiraIssue(rawIssue);
    const { contract } = normalized;

    const previousHash = this.knownContentHashes.get(contract.issue_key);
    const contentChanged = previousHash !== undefined && previousHash !== contract.content_hash;

    await this.repo.upsertProject({
      project_key: contract.project_key,
      name: normalized.projectName,
      last_synced_at: contract.updated_at,
    });
    await this.repo.upsertIssue(contract);
    if (normalized.links.length > 0) {
      await this.repo.upsertIssueLinks(normalized.links);
    }

    let staleEdgesMarked = 0;
    if (contentChanged) {
      staleEdgesMarked = await this.repo.markMemoryEdgesStaleForIssue(contract.issue_key);
    }

    const candidates = buildChunkCandidates({
      contract,
      descriptionCleanRaw: normalized.descriptionCleanRaw,
      comments: normalized.comments,
      epicContext,
    });

    const { toEmbed, unchanged } = diffChunks(candidates, this.knownChunkHashes);

    if (toEmbed.length > 0) {
      const embeddings = await this.embedder.embedTexts(toEmbed.map((chunk) => chunk.content));
      const chunksWithEmbeddings: UpsertChunkInput[] = toEmbed.map((chunk, idx) => {
        const embedding = embeddings[idx];
        if (!embedding) {
          throw new Error(`Missing embedding vector at index ${idx} for ${chunk.issue_key}`);
        }
        return { ...chunk, embedding };
      });
      await this.repo.upsertChunks(chunksWithEmbeddings);

      for (const chunk of toEmbed) {
        this.knownChunkHashes.set(
          `${chunk.issue_key}|${chunk.section}|${chunk.source_id}`,
          chunk.content_hash,
        );
      }
    }

    this.knownContentHashes.set(contract.issue_key, contract.content_hash);
    if (!this.lastSyncedAt || contract.updated_at > this.lastSyncedAt) {
      this.lastSyncedAt = contract.updated_at;
    }

    return {
      issue_key: contract.issue_key,
      content_changed: contentChanged,
      stale_edges_marked: staleEdgesMarked,
      chunks_embedded: toEmbed.length,
      chunks_skipped: unchanged.length,
    };
  }

  async handleWebhook(rawPayload: Buffer): Promise<WebhookHandleResult> {
    const parsedJson: unknown = JSON.parse(rawPayload.toString('utf8'));
    const payload = JiraWebhookPayloadSchema.parse(parsedJson);
    const payloadHash = computeContentHash(rawPayload.toString('utf8'));
    const eventUpdatedAt = normalizeIsoTimestamp(payload.issue.fields.updated);

    const isNew = await this.repo.recordSyncEventIfNew({
      issue_key: payload.issue.key,
      event_type: payload.webhookEvent,
      event_updated_at: eventUpdatedAt,
      payload_hash: payloadHash,
    });

    if (!isNew) {
      return { accepted: true, duplicate: true, syncResult: null };
    }

    const syncResult = await this.syncIssue(payload.issue);
    return { accepted: true, duplicate: false, syncResult };
  }

  async backfillProject(projectKey: string, updatedSinceIso?: string): Promise<SyncIssueResult[]> {
    if (!this.jiraClient) {
      throw new Error('JiraClient is not configured for backfill operations.');
    }
    if (!this.hydrated) {
      await this.hydrateCaches();
    }

    const issues = await this.jiraClient.fetchProjectIssues(projectKey, updatedSinceIso);
    const results: SyncIssueResult[] = [];
    for (const issue of issues) {
      results.push(await this.syncIssue(issue));
    }
    return results;
  }
}
