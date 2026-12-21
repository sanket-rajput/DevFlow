import { z } from 'zod';
import { IsoTimestampSchema, IssueKeySchema } from './common.js';
import { IssueLinkSchema } from './ticket.js';

export const ReadinessStatusSchema = z.enum(['READY', 'BLOCKED', 'AMBIGUOUS']);

export const ReadinessReportSchema = z.object({
  issue_key: IssueKeySchema,
  status: ReadinessStatusSchema,
  reasons: z.array(z.string()),
  open_blockers: z.array(IssueLinkSchema),
  clarification_checklist: z.array(z.string()),
  evaluated_at: IsoTimestampSchema,
});

export type ReadinessStatus = z.infer<typeof ReadinessStatusSchema>;
export type ReadinessReport = z.infer<typeof ReadinessReportSchema>;
