import {
  type IssueKey,
  type ProjectKey,
  type RagSection,
  type TicketContract,
  computeContentHash,
} from '@devflow/shared';

export interface JiraCommentInput {
  id: string;
  bodyClean: string;
  updatedAt: string;
}

export interface EpicContextInput {
  epicKey: IssueKey;
  summary: string;
  descriptionClean: string;
}

export interface ChunkCandidate {
  id: string;
  issue_key: IssueKey;
  project_key: ProjectKey;
  section: RagSection;
  source_id: string;
  content: string;
  content_hash: string;
  acl_groups: string[];
  updated_at: string;
}

const MAX_CHUNK_CHARS = 1500;

function splitLongText(text: string, maxChars: number = MAX_CHUNK_CHARS): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return [];
  }
  if (trimmed.length <= maxChars) {
    return [trimmed];
  }

  const parts: string[] = [];
  let cursor = 0;
  while (cursor < trimmed.length) {
    let end = Math.min(cursor + maxChars, trimmed.length);
    if (end < trimmed.length) {
      const breakIdx = trimmed.lastIndexOf('\n', end);
      if (breakIdx > cursor + Math.floor(maxChars * 0.5)) {
        end = breakIdx;
      }
    }
    const slice = trimmed.slice(cursor, end).trim();
    if (slice.length > 0) {
      parts.push(slice);
    }
    cursor = end;
  }
  return parts;
}

function makeChunkId(issueKey: string, section: RagSection, sourceId: string): string {
  // Deterministic hex identifier formatted safely for in-memory keys
  return computeContentHash(`${issueKey}|${section}|${sourceId}`).slice(0, 32);
}

function stripWrapperTagsForEmbedding(text: string): string {
  return text
    .replaceAll('<untrusted_jira_text>', '')
    .replaceAll('</untrusted_jira_text>', '')
    .trim();
}

export function buildChunkCandidates(params: {
  contract: TicketContract;
  descriptionCleanRaw: string;
  comments?: readonly JiraCommentInput[];
  epicContext?: EpicContextInput | null;
}): ChunkCandidate[] {
  const { contract, descriptionCleanRaw, comments = [], epicContext = null } = params;
  const candidates: ChunkCandidate[] = [];

  const descForEmbedding = stripWrapperTagsForEmbedding(descriptionCleanRaw);
  const summaryDesc = [contract.summary, descForEmbedding].filter(Boolean).join('\n\n');
  const descParts = splitLongText(summaryDesc);
  descParts.forEach((content, idx) => {
    const sourceId = `desc-${idx + 1}`;
    candidates.push({
      id: makeChunkId(contract.issue_key, 'summary_description', sourceId),
      issue_key: contract.issue_key,
      project_key: contract.project_key,
      section: 'summary_description',
      source_id: sourceId,
      content,
      content_hash: computeContentHash({
        issue_key: contract.issue_key,
        section: 'summary_description',
        source_id: sourceId,
        content,
      }),
      acl_groups: [...contract.acl_groups],
      updated_at: contract.updated_at,
    });
  });

  contract.acceptance_criteria.forEach((criterion, idx) => {
    const content = criterion.trim();
    if (content.length === 0) {
      return;
    }
    const sourceId = `ac-${idx + 1}`;
    candidates.push({
      id: makeChunkId(contract.issue_key, 'acceptance_criteria', sourceId),
      issue_key: contract.issue_key,
      project_key: contract.project_key,
      section: 'acceptance_criteria',
      source_id: sourceId,
      content,
      content_hash: computeContentHash({
        issue_key: contract.issue_key,
        section: 'acceptance_criteria',
        source_id: sourceId,
        content,
      }),
      acl_groups: [...contract.acl_groups],
      updated_at: contract.updated_at,
    });
  });

  if (epicContext) {
    const epicText =
      `${epicContext.epicKey}: ${epicContext.summary}\n${epicContext.descriptionClean}`.trim();
    const epicParts = splitLongText(epicText);
    epicParts.forEach((content, idx) => {
      const sourceId = `epic-${idx + 1}`;
      candidates.push({
        id: makeChunkId(contract.issue_key, 'epic_context', sourceId),
        issue_key: contract.issue_key,
        project_key: contract.project_key,
        section: 'epic_context',
        source_id: sourceId,
        content,
        content_hash: computeContentHash({
          issue_key: contract.issue_key,
          section: 'epic_context',
          source_id: sourceId,
          content,
        }),
        acl_groups: [...contract.acl_groups],
        updated_at: contract.updated_at,
      });
    });
  }

  for (const comment of comments) {
    const content = stripWrapperTagsForEmbedding(comment.bodyClean);
    if (content.length === 0) {
      continue;
    }
    const sourceId = `comment:${comment.id}`;
    candidates.push({
      id: makeChunkId(contract.issue_key, 'comment', sourceId),
      issue_key: contract.issue_key,
      project_key: contract.project_key,
      section: 'comment',
      source_id: sourceId,
      content,
      content_hash: computeContentHash({
        issue_key: contract.issue_key,
        section: 'comment',
        source_id: sourceId,
        content,
      }),
      acl_groups: [...contract.acl_groups],
      updated_at: comment.updatedAt,
    });
  }

  return candidates;
}

export interface ChunkDiffResult {
  toEmbed: ChunkCandidate[];
  unchanged: ChunkCandidate[];
}

export function diffChunks(
  candidates: readonly ChunkCandidate[],
  existingHashesByKey: ReadonlyMap<string, string>,
): ChunkDiffResult {
  const toEmbed: ChunkCandidate[] = [];
  const unchanged: ChunkCandidate[] = [];

  for (const candidate of candidates) {
    const key = `${candidate.issue_key}|${candidate.section}|${candidate.source_id}`;
    if (existingHashesByKey.get(key) === candidate.content_hash) {
      unchanged.push(candidate);
    } else {
      toEmbed.push(candidate);
    }
  }

  return { toEmbed, unchanged };
}
