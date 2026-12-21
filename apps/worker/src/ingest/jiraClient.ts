import { z } from 'zod';

export const RawJiraIssueLinkSchema = z.object({
  type: z.object({
    name: z.string(),
    inward: z.string().optional(),
    outward: z.string().optional(),
  }),
  inwardIssue: z
    .object({
      key: z.string(),
      fields: z.object({ status: z.object({ name: z.string() }).optional() }).optional(),
    })
    .optional(),
  outwardIssue: z
    .object({
      key: z.string(),
      fields: z.object({ status: z.object({ name: z.string() }).optional() }).optional(),
    })
    .optional(),
});

export const RawJiraCommentSchema = z.object({
  id: z.string(),
  body: z.unknown(),
  updated: z.string().optional(),
  created: z.string().optional(),
});

export const RawJiraIssueSchema = z.object({
  key: z.string(),
  fields: z.object({
    project: z.object({
      key: z.string(),
      name: z.string().optional(),
    }),
    summary: z.string().default(''),
    description: z.unknown().nullable().optional(),
    status: z.object({ name: z.string() }).optional(),
    priority: z.object({ name: z.string() }).nullable().optional(),
    labels: z.array(z.string()).optional(),
    parent: z.object({ key: z.string() }).nullable().optional(),
    issuelinks: z.array(RawJiraIssueLinkSchema).optional(),
    comment: z
      .object({
        comments: z.array(RawJiraCommentSchema).optional(),
      })
      .optional(),
    updated: z.string().optional(),
    security: z.object({ name: z.string() }).nullable().optional(),
  }),
});

export const RawJiraSearchResponseSchema = z.object({
  startAt: z.number().optional(),
  maxResults: z.number().optional(),
  total: z.number().optional(),
  nextPageToken: z.string().optional(),
  isLast: z.boolean().optional(),
  issues: z.array(RawJiraIssueSchema).default([]),
});

export const RawJiraTransitionsResponseSchema = z.object({
  transitions: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        to: z.object({ name: z.string() }).optional(),
      }),
    )
    .default([]),
});

export type RawJiraIssue = z.infer<typeof RawJiraIssueSchema>;
export type RawJiraComment = z.infer<typeof RawJiraCommentSchema>;
export type JiraTransition = z.infer<
  typeof RawJiraTransitionsResponseSchema
>['transitions'][number];

export interface JiraClientOptions {
  baseUrl: string;
  email: string;
  apiToken: string;
  fetchFn?: typeof fetch;
  maxRetries?: number;
  baseBackoffMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_BACKOFF_MS = 250;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }
  const asSeconds = Number(headerValue.trim());
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.ceil(asSeconds * 1000);
  }
  const asDate = Date.parse(headerValue);
  if (!Number.isNaN(asDate)) {
    return Math.max(0, asDate - Date.now());
  }
  return null;
}

export class JiraClient {
  private readonly baseUrl: string;
  private readonly authHeader: string;
  private readonly fetchFn: typeof fetch;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(options: JiraClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    const token = Buffer.from(`${options.email}:${options.apiToken}`, 'utf8').toString('base64');
    this.authHeader = `Basic ${token}`;
    this.fetchFn = options.fetchFn ?? fetch;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
    this.sleepFn = options.sleepFn ?? defaultSleep;
  }

  private async requestJson(path: string, init: RequestInit = {}): Promise<unknown> {
    const url = `${this.baseUrl}${path}`;
    let attempt = 0;

    while (true) {
      const response = await this.fetchFn(url, {
        ...init,
        headers: {
          Authorization: this.authHeader,
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(init.headers ?? {}),
        },
      });

      if (response.ok) {
        if (response.status === 204) {
          return null;
        }
        const text = await response.text();
        return text.length > 0 ? JSON.parse(text) : null;
      }

      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt >= this.maxRetries) {
        const body = await response.text().catch(() => '');
        throw new Error(
          `Jira API request failed (${response.status} ${response.statusText}) for ${path}: ${body.slice(0, 300)}`,
        );
      }

      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      const backoffMs = retryAfterMs ?? this.baseBackoffMs * 2 ** attempt;
      attempt += 1;
      await this.sleepFn(backoffMs);
    }
  }

  async getIssue(issueKey: string): Promise<RawJiraIssue> {
    const params = new URLSearchParams({
      fields:
        'project,summary,description,status,priority,labels,parent,issuelinks,comment,updated,security',
    });
    const raw = await this.requestJson(
      `/rest/api/3/issue/${encodeURIComponent(issueKey)}?${params.toString()}`,
    );
    return RawJiraIssueSchema.parse(raw);
  }

  async fetchProjectIssues(projectKey: string, updatedSinceIso?: string): Promise<RawJiraIssue[]> {
    const clauses = [`project = "${projectKey}"`];
    if (updatedSinceIso) {
      const formatted = updatedSinceIso.slice(0, 16).replace('T', ' ');
      clauses.push(`updated >= "${formatted}"`);
    }
    const jql = `${clauses.join(' AND ')} ORDER BY updated ASC`;

    const allIssues: RawJiraIssue[] = [];
    let startAt = 0;
    const maxResults = 50;
    let nextPageToken: string | undefined;

    while (true) {
      const params = new URLSearchParams({
        jql,
        maxResults: String(maxResults),
        fields:
          'project,summary,description,status,priority,labels,parent,issuelinks,comment,updated,security',
      });
      if (nextPageToken) {
        params.set('nextPageToken', nextPageToken);
      } else {
        params.set('startAt', String(startAt));
      }

      const raw = await this.requestJson(`/rest/api/3/search/jql?${params.toString()}`);
      const page = RawJiraSearchResponseSchema.parse(raw);
      allIssues.push(...page.issues);

      if (page.isLast === true) {
        break;
      }
      if (page.nextPageToken) {
        nextPageToken = page.nextPageToken;
        continue;
      }
      if (
        page.issues.length < maxResults ||
        (page.total !== undefined && startAt + page.issues.length >= page.total)
      ) {
        break;
      }
      startAt += page.issues.length;
    }

    return allIssues;
  }

  /**
   * Lists available workflow transitions for an issue (never hardcode transition IDs).
   */
  async getTransitions(issueKey: string): Promise<JiraTransition[]> {
    const raw = await this.requestJson(
      `/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`,
    );
    return RawJiraTransitionsResponseSchema.parse(raw).transitions;
  }

  /**
   * Adds an ADF-formatted comment to a Jira Cloud issue.
   * Callers MUST gate this behind ENABLE_JIRA_WRITEBACK=true and explicit human approval.
   */
  async addComment(issueKey: string, commentText: string): Promise<{ id: string | null }> {
    const adfBody = {
      body: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: commentText }],
          },
        ],
      },
    };
    const raw = await this.requestJson(
      `/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`,
      {
        method: 'POST',
        body: JSON.stringify(adfBody),
      },
    );
    const parsed = z.object({ id: z.string().optional() }).safeParse(raw);
    return { id: parsed.success ? (parsed.data.id ?? null) : null };
  }

  /**
   * Transitions a Jira Cloud issue by querying /transitions first to resolve the ID dynamically.
   * Callers MUST gate this behind ENABLE_JIRA_WRITEBACK=true and explicit human approval.
   */
  async transitionIssue(
    issueKey: string,
    targetStatusOrId: string,
  ): Promise<{ transition_id: string; transition_name: string }> {
    const transitions = await this.getTransitions(issueKey);
    const targetLower = targetStatusOrId.trim().toLowerCase();
    const matched = transitions.find(
      (t) =>
        t.id === targetStatusOrId.trim() ||
        t.name.toLowerCase() === targetLower ||
        (t.to?.name.toLowerCase() ?? '') === targetLower,
    );

    if (!matched) {
      const available = transitions.map((t) => `${t.id}:${t.name}`).join(', ') || 'none';
      throw new Error(
        `No matching Jira transition "${targetStatusOrId}" for ${issueKey}. Available: ${available}`,
      );
    }

    await this.requestJson(`/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`, {
      method: 'POST',
      body: JSON.stringify({ transition: { id: matched.id } }),
    });

    return { transition_id: matched.id, transition_name: matched.name };
  }
}
