import { z } from 'zod';
import {
  ContentHashSchema,
  IsoTimestampSchema,
  IssueKeySchema,
  ProjectKeySchema,
} from './common.js';

export const IssueLinkTypeSchema = z.enum(['blocks', 'is_blocked_by', 'relates_to', 'parent_epic']);

export const IssueLinkSchema = z.object({
  source_key: IssueKeySchema,
  target_key: IssueKeySchema,
  link_type: IssueLinkTypeSchema,
  target_status: z.string().min(1).optional(),
});

export const TicketContractSchema = z.object({
  issue_key: IssueKeySchema,
  project_key: ProjectKeySchema,
  epic_key: IssueKeySchema.nullable(),
  status: z.string().min(1),
  priority: z.string().min(1).nullable(),
  summary: z.string().min(1),
  description_clean: z.string(),
  acceptance_criteria: z.array(z.string()),
  constraints: z.array(z.string()),
  blockers: z.array(IssueLinkSchema),
  missing_fields: z.array(z.string()),
  content_hash: ContentHashSchema,
  updated_at: IsoTimestampSchema,
  acl_groups: z.array(z.string()),
  untrusted_content_wrapped: z.boolean(),
});

export type IssueLinkType = z.infer<typeof IssueLinkTypeSchema>;
export type IssueLink = z.infer<typeof IssueLinkSchema>;
export type TicketContract = z.infer<typeof TicketContractSchema>;
