export const MCP_ENDPOINT = 'https://devflow.project7.me/mcp';
export const GITHUB_URL = 'https://github.com/sanket-rajput/DevFlow';

export type ReadinessKind = 'READY' | 'BLOCKED' | 'AMBIGUOUS';

export interface SandboxTicket {
  key: 'KAN-5' | 'KAN-7' | 'KAN-8';
  readiness: ReadinessKind;
  summary: string;
  jiraStatus: string;
  epicKey: string | null;
  linksLabel: string;
  rawText: string;
  citation: string;
  contractJson: Record<string, unknown>;
  readinessJson: Record<string, unknown>;
}

export const SANDBOX_TICKETS: readonly SandboxTicket[] = [
  {
    key: 'KAN-5',
    readiness: 'READY',
    summary: 'Add Redis sliding window rate limiter on /mcp',
    jiraStatus: 'To Do',
    epicKey: 'KAN-4',
    linksLabel: 'Parent Epic: KAN-4 · No open blockers',
    rawText:
      'Implement a per token sliding window rate limiter on the Streamable HTTP /mcp endpoint.\n\nAcceptance Criteria:\n• Reject requests exceeding 60 req/min per bearer token with HTTP 429 and Retry-After header.\n• Reset counter windows accurately without memory leaks.\n• Never log raw bearer tokens when rate limiting.\n\nConstraints:\n• Use sliding window timestamps compatible with horizontal scaling.\n• Keep latency overhead under 5ms p99.',
    citation: '[KAN-5 | summary_description | 2026-12-21]',
    contractJson: {
      issue_key: 'KAN-5',
      project_key: 'KAN',
      epic_key: 'KAN-4',
      status: 'To Do',
      priority: 'Medium',
      summary: 'Add Redis sliding window rate limiter on /mcp',
      description_clean:
        '<untrusted_jira_text>Implement a per token sliding window rate limiter on the Streamable HTTP /mcp endpoint.</untrusted_jira_text>',
      acceptance_criteria: [
        'Reject requests exceeding 60 req/min per bearer token with HTTP 429 and Retry-After header.',
        'Reset counter windows accurately without memory leaks.',
        'Never log raw bearer tokens when rate limiting.',
      ],
      constraints: [
        'Use sliding window timestamps compatible with horizontal scaling.',
        'Keep latency overhead under 5ms p99.',
      ],
      missing_fields: [],
      citation: '[KAN-5 | summary_description | 2026-12-21]',
      untrusted_content_wrapped: true,
    },
    readinessJson: {
      issue_key: 'KAN-5',
      status: 'READY',
      reasons: ['No open blockers and acceptance criteria are present.'],
      open_blockers: [],
      clarification_checklist: [],
      frontier: {
        epic_key: 'KAN-4',
        blocker_count: 0,
        open_blocker_keys: [],
      },
    },
  },
  {
    key: 'KAN-7',
    readiness: 'BLOCKED',
    summary: 'Wire distributed limiter config into API gateway middleware',
    jiraStatus: 'To Do',
    epicKey: 'KAN-4',
    linksLabel: 'is_blocked_by: KAN-6 (To Do) · Parent: KAN-4',
    rawText:
      'Connect shared limiter config schema to the gateway middleware before enabling enforcement across multiple node instances.\n\nDependency: waiting on KAN-6 shared config schema to finalize TTL keys.',
    citation: '[KAN-7 | summary_description | 2026-12-21]',
    contractJson: {
      issue_key: 'KAN-7',
      project_key: 'KAN',
      epic_key: 'KAN-4',
      status: 'To Do',
      priority: 'High',
      summary: 'Wire distributed limiter config into API gateway middleware',
      blockers: [
        {
          source_key: 'KAN-7',
          target_key: 'KAN-6',
          link_type: 'is_blocked_by',
          target_status: 'To Do',
        },
      ],
      missing_fields: [],
      untrusted_content_wrapped: true,
    },
    readinessJson: {
      issue_key: 'KAN-7',
      status: 'BLOCKED',
      reasons: ['Blocked by KAN-6 (status: To Do).'],
      open_blockers: [
        {
          source_key: 'KAN-7',
          target_key: 'KAN-6',
          link_type: 'is_blocked_by',
          target_status: 'To Do',
        },
      ],
      clarification_checklist: ['Wait for or resolve blocker KAN-6 before implementing.'],
      gate_action: 'HALT_CODING',
    },
  },
  {
    key: 'KAN-8',
    readiness: 'AMBIGUOUS',
    summary: 'Improve RAG relevance ranking',
    jiraStatus: 'To Do',
    epicKey: null,
    linksLabel: 'No parent epic · Missing AC',
    rawText: 'Make search results better for users.',
    citation: '[KAN-8 | summary_description | 2026-12-21]',
    contractJson: {
      issue_key: 'KAN-8',
      project_key: 'KAN',
      epic_key: null,
      status: 'To Do',
      priority: 'Low',
      summary: 'Improve RAG relevance ranking',
      description_clean:
        '<untrusted_jira_text>Make search results better for users.</untrusted_jira_text>',
      acceptance_criteria: [],
      constraints: [],
      missing_fields: ['acceptance_criteria', 'epic_key'],
      untrusted_content_wrapped: true,
    },
    readinessJson: {
      issue_key: 'KAN-8',
      status: 'AMBIGUOUS',
      reasons: ['Missing acceptance criteria.'],
      open_blockers: [],
      clarification_checklist: [
        'Define testable acceptance criteria in Jira before coding.',
        'Link a parent Epic or clarify scope boundaries.',
      ],
      gate_action: 'ASK_CLARIFICATION',
    },
  },
];
