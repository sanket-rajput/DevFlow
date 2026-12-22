import { describe, expect, it } from 'vitest';
import { type WebhookDeadLetter, WebhookCoalescer } from '../ingest/webhookQueue.js';

describe('WebhookCoalescer backpressure and dead-letter handling', () => {
  it('coalesces bursty webhooks per issue_key and preserves newest payload', async () => {
    const processed: Array<{ issueKey: string; body: string }> = [];
    let releaseFirst: () => void = () => undefined;

    const queue = new WebhookCoalescer(
      async (job) => {
        if (job.issueKey === 'DEV-1') {
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
        }
        processed.push({ issueKey: job.issueKey, body: job.rawPayload.toString('utf8') });
      },
      { maxConcurrency: 1, maxAttempts: 2, baseBackoffMs: 1 },
    );

    queue.enqueue('DEV-1', 'jira:issue_updated', Buffer.from('first'));
    // While DEV-1 is in flight, coalesce 3 bursts for DEV-2
    queue.enqueue('DEV-2', 'jira:issue_updated', Buffer.from('old-1'));
    queue.enqueue('DEV-2', 'jira:issue_updated', Buffer.from('old-2'));
    const last = queue.enqueue('DEV-2', 'jira:issue_updated', Buffer.from('newest'));
    expect(last.coalesced).toBe(true);

    releaseFirst();
    await queue.waitForIdle();

    expect(processed).toEqual([
      { issueKey: 'DEV-1', body: 'first' },
      { issueKey: 'DEV-2', body: 'newest' },
    ]);
    expect(queue.getStats().coalesced).toBe(2);
    expect(queue.getStats().deadLetters).toBe(0);
  });

  it('retries failed jobs and records exhausted errors in dead-letter sink', async () => {
    const deadLetters: WebhookDeadLetter[] = [];
    let attempts = 0;

    const queue = new WebhookCoalescer(
      async () => {
        attempts += 1;
        throw new Error('simulated db outage');
      },
      {
        maxConcurrency: 2,
        maxAttempts: 3,
        baseBackoffMs: 1,
        onDeadLetter: (entry) => {
          deadLetters.push(entry);
        },
      },
    );

    queue.enqueue('DEV-9', 'jira:issue_updated', Buffer.from('{}'));
    await queue.waitForIdle();

    expect(attempts).toBe(3);
    expect(deadLetters).toHaveLength(1);
    expect(deadLetters[0]?.issue_key).toBe('DEV-9');
    expect(deadLetters[0]?.attempts).toBe(3);
    expect(deadLetters[0]?.last_error).toContain('simulated db outage');
  });
});
