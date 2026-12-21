import type { Citation, RagChunk } from '../schemas/rag.js';

export function formatCitation(
  chunk: Pick<RagChunk, 'issue_key' | 'section' | 'updated_at'>,
): string {
  const datePart = chunk.updated_at.slice(0, 10);
  return `[${chunk.issue_key} | ${chunk.section} | ${datePart}]`;
}

export function buildCitation(
  chunk: Pick<RagChunk, 'issue_key' | 'section' | 'source_id' | 'updated_at'>,
): Citation {
  return {
    issue_key: chunk.issue_key,
    section: chunk.section,
    source_id: chunk.source_id,
    updated_at: chunk.updated_at,
    label: formatCitation(chunk),
  };
}
