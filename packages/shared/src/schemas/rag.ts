import { z } from 'zod';
import {
  AclScopeSchema,
  ContentHashSchema,
  IsoTimestampSchema,
  IssueKeySchema,
  ProjectKeySchema,
} from './common.js';

export const RagSectionSchema = z.enum([
  'summary_description',
  'acceptance_criteria',
  'comment',
  'epic_context',
]);

export const RagChunkSchema = z.object({
  id: z.string().min(1),
  issue_key: IssueKeySchema,
  project_key: ProjectKeySchema,
  section: RagSectionSchema,
  source_id: z.string().min(1),
  content: z.string().min(1),
  content_hash: ContentHashSchema,
  acl_groups: z.array(z.string()),
  updated_at: IsoTimestampSchema,
  score: z.number().min(-1).max(1).optional(),
});

export const CitationSchema = z.object({
  issue_key: IssueKeySchema,
  section: RagSectionSchema,
  source_id: z.string().min(1),
  updated_at: IsoTimestampSchema,
  label: z.string().min(1),
  stale_memory_count: z.number().int().min(0).optional(),
  last_synced_at: IsoTimestampSchema.optional(),
});

export const RagQueryRequestSchema = z.object({
  question: z.string().min(1),
  project_key: ProjectKeySchema.optional(),
  issue_key: IssueKeySchema.optional(),
  top_k: z.number().int().min(1).max(20).default(6),
  min_score: z.number().min(0).max(1).default(0.45),
});

export const RagQueryOkResponseSchema = z.object({
  status: z.literal('OK'),
  chunks: z.array(RagChunkSchema),
  citations: z.array(CitationSchema),
});

export const RagQueryInsufficientResponseSchema = z.object({
  status: z.literal('INSUFFICIENT_JIRA_CONTEXT'),
  reason: z.string().min(1),
  checked_scope: AclScopeSchema,
});

export const RagQueryResponseSchema = z.discriminatedUnion('status', [
  RagQueryOkResponseSchema,
  RagQueryInsufficientResponseSchema,
]);

export type RagSection = z.infer<typeof RagSectionSchema>;
export type RagChunk = z.infer<typeof RagChunkSchema>;
export type Citation = z.infer<typeof CitationSchema>;
export type RagQueryRequest = z.infer<typeof RagQueryRequestSchema>;
export type RagQueryOkResponse = z.infer<typeof RagQueryOkResponseSchema>;
export type RagQueryInsufficientResponse = z.infer<typeof RagQueryInsufficientResponseSchema>;
export type RagQueryResponse = z.infer<typeof RagQueryResponseSchema>;
