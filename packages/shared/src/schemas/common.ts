import { z } from 'zod';

export const IssueKeySchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]+-\d+$/, 'Issue key must match format like DEV-142');

export const ProjectKeySchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]+$/, 'Project key must match uppercase letters, digits, or underscores');

export const AclScopeSchema = z.object({
  allowed_projects: z.array(ProjectKeySchema),
  allowed_groups: z.array(z.string().min(1)),
});

export const IsoTimestampSchema = z.string().datetime({ offset: true });

export const ContentHashSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/, 'Content hash must be a lowercase 64-character SHA-256 hex digest');

export type IssueKey = z.infer<typeof IssueKeySchema>;
export type ProjectKey = z.infer<typeof ProjectKeySchema>;
export type AclScope = z.infer<typeof AclScopeSchema>;
export type IsoTimestamp = z.infer<typeof IsoTimestampSchema>;
export type ContentHash = z.infer<typeof ContentHashSchema>;
