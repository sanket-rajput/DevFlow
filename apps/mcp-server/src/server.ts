import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  type ToolContext,
  handleConnectJiraCheck,
  handleExpandNeighbors,
  handleListBlockers,
  handleQueryJiraRag,
  handleRecordAgentMemory,
  handleRevealSeed,
  handleVerifyTicketReadiness,
} from './tools/handlers.js';

export const MCP_SERVER_NAME = 'devflow-mcp-server';
export const MCP_SERVER_VERSION = '0.1.0';

function toTextResult(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function toErrorResult(error: unknown) {
  const message = error instanceof Error ? error.message : 'Unexpected tool execution error';
  return {
    isError: true,
    content: [{ type: 'text' as const, text: JSON.stringify({ error: message }) }],
  };
}

export function createDevFlowMcpServer(ctx: ToolContext): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { capabilities: { tools: {} } },
  );

  server.registerTool(
    'connect_jira_check',
    {
      title: 'Check BYOK Jira Credentials',
      description:
        'Checks whether caller BYOK Jira credentials (X-Jira-Base-Url, X-Jira-Email, X-Jira-Api-Token) are configured without exposing raw secrets.',
      inputSchema: z.object({}),
    },
    async () => toTextResult(handleConnectJiraCheck(ctx)),
  );

  server.registerTool(
    'reveal_seed',
    {
      title: 'Reveal Ticket Seed',
      description:
        'Returns the sanitized TicketContract and compact FrontierSummary (blocker counts, Epic key, memory & stale counts) without dumping neighbor bodies.',
      inputSchema: z.object({
        issue_key: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/),
      }),
    },
    async (args) => {
      try {
        return toTextResult(await handleRevealSeed(ctx, args));
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  server.registerTool(
    'verify_ticket_readiness',
    {
      title: 'Verify Ticket Readiness',
      description:
        'Gates coding by evaluating open blockers, acceptance criteria, and missing fields (READY | BLOCKED | AMBIGUOUS).',
      inputSchema: z.object({
        issue_key: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/),
      }),
    },
    async (args) => {
      try {
        return toTextResult(await handleVerifyTicketReadiness(ctx, args));
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  server.registerTool(
    'expand_neighbors',
    {
      title: 'Expand Graph Neighbors',
      description:
        'Performs bounded 1-hop or 2-hop ACL-filtered expansion across issue_links and memory_edges.',
      inputSchema: z.object({
        node_id: z.string().min(1),
        edge_types: z
          .array(
            z.enum([
              'blocks',
              'is_blocked_by',
              'relates_to',
              'parent_epic',
              'DECIDED_IN',
              'SUPERSEDES',
              'TOUCHES_FILE',
              'SOLVES',
            ]),
          )
          .optional(),
        max_depth: z.number().int().min(1).max(2).optional(),
      }),
    },
    async (args) => {
      try {
        return toTextResult(await handleExpandNeighbors(ctx, args));
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  server.registerTool(
    'query_jira_rag',
    {
      title: 'Query Grounded Jira RAG',
      description:
        'Answers follow-ups strictly from indexed ACL-filtered Jira chunks. Returns INSUFFICIENT_JIRA_CONTEXT when below similarity threshold.',
      inputSchema: z.object({
        question: z.string().min(1),
        issue_key: z
          .string()
          .regex(/^[A-Z][A-Z0-9_]+-\d+$/)
          .optional(),
        project_key: z
          .string()
          .regex(/^[A-Z][A-Z0-9_]+$/)
          .optional(),
        top_k: z.number().int().min(1).max(20).optional(),
        min_score: z.number().min(0).max(1).optional(),
      }),
    },
    async (args) => {
      try {
        return toTextResult(await handleQueryJiraRag(ctx, args));
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  server.registerTool(
    'record_agent_memory',
    {
      title: 'Record Agent Memory',
      description:
        'Server-gated write storing agent_verified DECISION/FIX/GOTCHA/ARCHITECTURE_NOTE nodes with optional SUPERSEDES linkage. Rejects jira_authoritative overwrites.',
      inputSchema: z.object({
        issue_key: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/),
        project_key: z.string().regex(/^[A-Z][A-Z0-9_]+$/),
        kind: z.enum(['DECISION', 'FIX', 'GOTCHA', 'ARCHITECTURE_NOTE']),
        summary: z.string().min(1),
        file_refs: z.array(z.string().min(1)).optional(),
        supersedes_id: z.string().min(1).nullable().optional(),
        source_tier: z.string().optional(),
      }),
    },
    async (args) => {
      try {
        return toTextResult(await handleRecordAgentMemory(ctx, args));
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  server.registerTool(
    'list_blockers',
    {
      title: 'List Ticket Blockers',
      description:
        'Lists blocking dependencies and resolved statuses for an authorized Jira issue.',
      inputSchema: z.object({
        issue_key: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/),
      }),
    },
    async (args) => {
      try {
        return toTextResult(await handleListBlockers(ctx, args));
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  return server;
}
