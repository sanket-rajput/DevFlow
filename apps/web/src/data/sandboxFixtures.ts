export const MCP_ENDPOINT = 'https://devflow.project7.me/mcp';
export const GITHUB_URL = 'https://github.com/sanket-rajput/DevFlow';

export type ReadinessKind = 'READY' | 'BLOCKED' | 'AMBIGUOUS';

export interface GateStepSpec {
  id: string;
  name: string;
  tool: string;
  status: 'ok' | 'blocked' | 'ambiguous' | 'skipped';
  detail: string;
}

export interface SandboxTicket {
  key: 'KAN-5' | 'KAN-6' | 'KAN-8';
  readiness: ReadinessKind;
  gateAction: 'ALLOW_CODING' | 'HALT_CODING' | 'ASK_CLARIFICATION';
  summary: string;
  jiraStatus: string;
  epicKey: string | null;
  linksLabel: string;
  rawText: string;
  citation: string;
  culpritChain?: string[];
  steps: GateStepSpec[];
  contractJson: Record<string, unknown>;
  readinessJson: Record<string, unknown>;
}

/**
 * Sample fixtures aligned with live Jira project KAN verified on EC2 Postgres:
 *   KAN-5: parent_epic KAN-4, missing_fields [] (READY)
 *   KAN-6: is_blocked_by KAN-7, parent_epic KAN-4 (BLOCKED)
 *   KAN-8: missing_fields [acceptance_criteria, epic_key] (AMBIGUOUS)
 */
export const SANDBOX_TICKETS: readonly SandboxTicket[] = [
  {
    key: 'KAN-5',
    readiness: 'READY',
    gateAction: 'ALLOW_CODING',
    summary: 'Add Redis sliding window rate limiter on /mcp',
    jiraStatus: 'To Do',
    epicKey: 'KAN-4',
    linksLabel: 'Parent KAN-4, no open blockers',
    rawText:
      'Implement a per token sliding window rate limiter on the Streamable HTTP /mcp endpoint.\n\nAcceptance Criteria:\n• Reject requests above 60 req/min per bearer token with HTTP 429 and Retry-After.\n• Reset windows accurately without memory leaks.\n• Never log raw bearer tokens when rate limiting.\n\nConstraints:\n• Keep latency overhead under 5ms p99.',
    citation: '[KAN-5 | summary_description | 2026-12-21]',
    steps: [
      {
        id: '01',
        name: 'read_ticket',
        tool: 'reveal_seed',
        status: 'ok',
        detail: 'Parsed contract, sanitized ADF, wrapped untrusted text',
      },
      {
        id: '02',
        name: 'check_blockers',
        tool: 'list_blockers',
        status: 'ok',
        detail: '0 open blockers found',
      },
      {
        id: '03',
        name: 'check_criteria',
        tool: 'verify_ticket_readiness',
        status: 'ok',
        detail: '3 acceptance criteria verified',
      },
      {
        id: '04',
        name: 'verdict',
        tool: 'ALLOW_CODING',
        status: 'ok',
        detail: 'Safe to start implementation',
      },
    ],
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
        'Reject requests above 60 req/min per bearer token with HTTP 429 and Retry-After.',
        'Reset windows accurately without memory leaks.',
        'Never log raw bearer tokens when rate limiting.',
      ],
      constraints: ['Keep latency overhead under 5ms p99.'],
      blockers: [],
      missing_fields: [],
      citation: '[KAN-5 | summary_description | 2026-12-21]',
      untrusted_content_wrapped: true,
    },
    readinessJson: {
      issue_key: 'KAN-5',
      status: 'READY',
      gate_action: 'ALLOW_CODING',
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
    key: 'KAN-6',
    readiness: 'BLOCKED',
    gateAction: 'HALT_CODING',
    summary: 'Provision shared Redis/in-memory limiter config schema',
    jiraStatus: 'To Do',
    epicKey: 'KAN-4',
    linksLabel: 'Blocked by KAN-7 (To Do), parent KAN-4',
    rawText:
      'Define the shared rate limiter config schema used by both Redis and in memory sliding window stores.\n\nDependency: blocked until KAN-7 (Enforce per project rate limit quotas in /mcp) finishes quota shape decisions.',
    citation: '[KAN-6 | summary_description | 2026-12-21]',
    culpritChain: ['KAN-6', 'is_blocked_by', 'KAN-7'],
    steps: [
      {
        id: '01',
        name: 'read_ticket',
        tool: 'reveal_seed',
        status: 'ok',
        detail: 'Parsed contract, sanitized ADF, wrapped untrusted text',
      },
      {
        id: '02',
        name: 'check_blockers',
        tool: 'list_blockers',
        status: 'blocked',
        detail: 'Open blocker KAN-7 (To Do)',
      },
      {
        id: '03',
        name: 'check_criteria',
        tool: 'verify_ticket_readiness',
        status: 'skipped',
        detail: 'Skipped after open blocker',
      },
      {
        id: '04',
        name: 'verdict',
        tool: 'HALT_CODING',
        status: 'blocked',
        detail: 'Stopped before editing code',
      },
    ],
    contractJson: {
      issue_key: 'KAN-6',
      project_key: 'KAN',
      epic_key: 'KAN-4',
      status: 'To Do',
      priority: 'High',
      summary: 'Provision shared Redis/in-memory limiter config schema',
      description_clean:
        '<untrusted_jira_text>Define the shared rate limiter config schema used by both Redis and in memory sliding window stores.</untrusted_jira_text>',
      acceptance_criteria: ['Export strict Zod schema for shared limiter config.'],
      constraints: ['Keep single node in memory fallback intact.'],
      blockers: [
        {
          source_key: 'KAN-6',
          target_key: 'KAN-7',
          link_type: 'is_blocked_by',
          target_status: 'To Do',
        },
      ],
      missing_fields: [],
      untrusted_content_wrapped: true,
    },
    readinessJson: {
      issue_key: 'KAN-6',
      status: 'BLOCKED',
      gate_action: 'HALT_CODING',
      reasons: ['Blocked by KAN-7 (status: To Do).'],
      open_blockers: [
        {
          source_key: 'KAN-6',
          target_key: 'KAN-7',
          link_type: 'is_blocked_by',
          target_status: 'To Do',
        },
      ],
      clarification_checklist: ['Wait for or resolve blocker KAN-7 before implementing.'],
    },
  },
  {
    key: 'KAN-8',
    readiness: 'AMBIGUOUS',
    gateAction: 'ASK_CLARIFICATION',
    summary: 'Fix webhook retry bug',
    jiraStatus: 'To Do',
    epicKey: null,
    linksLabel: 'No parent epic, missing acceptance criteria',
    rawText: 'Retries are broken sometimes when Jira sends duplicate updates.',
    citation: '[KAN-8 | summary_description | 2026-12-21]',
    steps: [
      {
        id: '01',
        name: 'read_ticket',
        tool: 'reveal_seed',
        status: 'ok',
        detail: 'Parsed contract, sanitized ADF, wrapped untrusted text',
      },
      {
        id: '02',
        name: 'check_blockers',
        tool: 'list_blockers',
        status: 'ok',
        detail: '0 open blockers found',
      },
      {
        id: '03',
        name: 'check_criteria',
        tool: 'verify_ticket_readiness',
        status: 'ambiguous',
        detail: 'Missing acceptance_criteria and epic_key',
      },
      {
        id: '04',
        name: 'verdict',
        tool: 'ASK_CLARIFICATION',
        status: 'ambiguous',
        detail: 'Returned checklist before coding',
      },
    ],
    contractJson: {
      issue_key: 'KAN-8',
      project_key: 'KAN',
      epic_key: null,
      status: 'To Do',
      priority: 'Low',
      summary: 'Fix webhook retry bug',
      description_clean:
        '<untrusted_jira_text>Retries are broken sometimes when Jira sends duplicate updates.</untrusted_jira_text>',
      acceptance_criteria: [],
      constraints: [],
      blockers: [],
      missing_fields: ['acceptance_criteria', 'epic_key'],
      untrusted_content_wrapped: true,
    },
    readinessJson: {
      issue_key: 'KAN-8',
      status: 'AMBIGUOUS',
      gate_action: 'ASK_CLARIFICATION',
      reasons: ['Missing acceptance criteria.'],
      open_blockers: [],
      clarification_checklist: [
        'Define testable acceptance criteria in Jira before coding.',
        'Link a parent Epic or clarify retry backoff boundaries.',
      ],
    },
  },
];

export interface HowItWorksStep {
  num: string;
  title: string;
  detail: string;
  tool: string;
}

export const HOW_IT_WORKS_STEPS: readonly HowItWorksStep[] = [
  {
    num: '01',
    title: 'Pass a Jira key',
    detail:
      'Your agent calls reveal_seed with a key like KAN-5. DevFlow fetches the sanitized contract and frontier counts without dumping neighbor histories.',
    tool: 'reveal_seed',
  },
  {
    num: '02',
    title: 'Run the readiness gate',
    detail:
      'DevFlow checks open is_blocked_by links and missing acceptance criteria, returning ALLOW_CODING, HALT_CODING, or ASK_CLARIFICATION.',
    tool: 'verify_ticket_readiness',
  },
  {
    num: '03',
    title: 'Code from grounded context',
    detail:
      'Follow up questions query ACL filtered pgvector chunks. Weak evidence returns INSUFFICIENT_JIRA_CONTEXT instead of guessing specs.',
    tool: 'query_jira_rag',
  },
];

export interface SecurityCell {
  index: string;
  signal: 'iris' | 'ok' | 'quality' | 'coherence';
  title: string;
  desc: string;
  proofLabel: string;
  proofUrl: string;
}

export const SECURITY_CELLS: readonly SecurityCell[] = [
  {
    index: '01',
    signal: 'iris',
    title: 'OAuth 2.1 and PKCE S256',
    desc: 'RFC 9728 protected resource discovery, CIMD and DCR, one time auth codes, and rotating refresh tokens bound to the canonical MCP audience on every request.',
    proofLabel: 'apps/mcp-server/src/auth/jwt.ts',
    proofUrl: `${GITHUB_URL}/blob/main/apps/mcp-server/src/auth/jwt.ts`,
  },
  {
    index: '02',
    signal: 'ok',
    title: 'AES-256-GCM vault',
    desc: 'Jira credentials stay encrypted at rest with fresh 96 bit IVs, authentication tags, key versioning, and dual key rotation. Raw tokens never appear in JWTs or logs.',
    proofLabel: 'apps/mcp-server/src/auth/vault.ts',
    proofUrl: `${GITHUB_URL}/blob/main/apps/mcp-server/src/auth/vault.ts`,
  },
  {
    index: '03',
    signal: 'quality',
    title: 'Injection shield',
    desc: 'Atlassian Document Format converts to plain Markdown, override directives are redacted, and untrusted ticket text stays wrapped in <untrusted_jira_text>.',
    proofLabel: 'apps/worker/src/ingest/sanitizer.ts',
    proofUrl: `${GITHUB_URL}/blob/main/apps/worker/src/ingest/sanitizer.ts`,
  },
  {
    index: '04',
    signal: 'coherence',
    title: 'Grounded abstention',
    desc: 'Project ACLs and similarity cutoffs run before LIMIT in pgvector. DevFlow returns INSUFFICIENT_JIRA_CONTEXT when evidence falls below threshold.',
    proofLabel: 'db/migrations/004_acl_rpc_functions.sql',
    proofUrl: `${GITHUB_URL}/blob/main/db/migrations/004_acl_rpc_functions.sql`,
  },
];

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: 'writeback',
    question: 'Does DevFlow edit my Jira tickets or post comments automatically?',
    answer:
      'No. ENABLE_JIRA_WRITEBACK defaults to false in production. The worker returns HTTP 403 on write back calls unless you explicitly enable the flag and approve each action.',
  },
  {
    id: 'blocked',
    question: 'What happens when a ticket is blocked by another issue?',
    answer:
      'verify_ticket_readiness inspects open is_blocked_by links. If any blocker is not Done, Closed, Resolved, or Cancelled, it returns BLOCKED with the blocking key and a HALT_CODING action.',
  },
  {
    id: 'vague',
    question: 'What happens when a ticket has no acceptance criteria?',
    answer:
      'DevFlow detects empty acceptance_criteria or missing summary or description fields, returns AMBIGUOUS, and outputs a clarification checklist so your agent asks instead of guessing.',
  },
  {
    id: 'storage',
    question: 'Where are Jira tokens and indexed ticket chunks stored?',
    answer:
      'Jira credentials are encrypted with AES-256-GCM inside PostgreSQL (jira_connections) with key_version metadata. Ticket chunks and 384 dim vectors live in pgvector with ACL filtering before LIMIT. Tokens are never placed in JWTs or logs.',
  },
];
