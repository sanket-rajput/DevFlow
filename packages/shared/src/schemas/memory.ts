import { z } from 'zod';
import { IsoTimestampSchema, IssueKeySchema, ProjectKeySchema } from './common.js';
import { TicketContractSchema } from './ticket.js';

export const MemoryKindSchema = z.enum(['DECISION', 'FIX', 'GOTCHA', 'ARCHITECTURE_NOTE']);

export const MemorySourceTierSchema = z.enum(['jira_authoritative', 'agent_verified']);

export const MemoryEdgeTypeSchema = z.enum(['DECIDED_IN', 'SUPERSEDES', 'TOUCHES_FILE', 'SOLVES']);

export const MemoryEdgeStatusSchema = z.enum(['ACTIVE', 'STALE_REVIEW', 'SUPERSEDED']);

export const MemoryNodeSchema = z.object({
  id: z.string().min(1),
  issue_key: IssueKeySchema,
  project_key: ProjectKeySchema,
  kind: MemoryKindSchema,
  summary: z.string().min(1),
  file_refs: z.array(z.string()),
  source_tier: MemorySourceTierSchema,
  acl_groups: z.array(z.string()),
  created_at: IsoTimestampSchema,
  superseded_by: z.string().min(1).nullable(),
});

export const MemoryEdgeSchema = z.object({
  id: z.string().min(1),
  source_id: z.string().min(1),
  target_id: z.string().min(1),
  edge_type: MemoryEdgeTypeSchema,
  status: MemoryEdgeStatusSchema,
  created_at: IsoTimestampSchema,
  updated_at: IsoTimestampSchema,
});

export const FrontierSummarySchema = z.object({
  issue_key: IssueKeySchema,
  blocker_count: z.number().int().min(0),
  open_blocker_keys: z.array(IssueKeySchema),
  epic_key: IssueKeySchema.nullable(),
  memory_node_count: z.number().int().min(0),
  stale_memory_count: z.number().int().min(0),
});

export const SeedRevealResponseSchema = z.object({
  contract: TicketContractSchema,
  frontier: FrontierSummarySchema,
});

export type MemoryKind = z.infer<typeof MemoryKindSchema>;
export type MemorySourceTier = z.infer<typeof MemorySourceTierSchema>;
export type MemoryEdgeType = z.infer<typeof MemoryEdgeTypeSchema>;
export type MemoryEdgeStatus = z.infer<typeof MemoryEdgeStatusSchema>;
export type MemoryNode = z.infer<typeof MemoryNodeSchema>;
export type MemoryEdge = z.infer<typeof MemoryEdgeSchema>;
export type FrontierSummary = z.infer<typeof FrontierSummarySchema>;
export type SeedRevealResponse = z.infer<typeof SeedRevealResponseSchema>;
