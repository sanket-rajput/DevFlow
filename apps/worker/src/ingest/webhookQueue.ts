import { computeContentHash } from '@devflow/shared';

export interface WebhookJob {
  issueKey: string;
  eventType: string;
  rawPayload: Buffer;
  payloadHash: string;
  enqueuedAt: number;
}

export interface WebhookDeadLetter {
  issue_key: string;
  event_type: string;
  payload_hash: string;
  attempts: number;
  last_error: string;
  failed_at: string;
}

export interface WebhookCoalescerOptions {
  maxConcurrency?: number;
  maxAttempts?: number;
  baseBackoffMs?: number;
  onDeadLetter?: (entry: WebhookDeadLetter) => Promise<void> | void;
}

/**
 * Coalesces bursty Jira webhooks per `issue_key` (keeping the newest payload),
 * processes jobs with bounded concurrency and exponential backoff retries,
 * and records exhausted failures into a dead-letter sink.
 */
export class WebhookCoalescer {
  private readonly pending = new Map<string, WebhookJob>();
  private readonly inFlight = new Set<string>();
  private readonly deadLetters: WebhookDeadLetter[] = [];
  private readonly maxConcurrency: number;
  private readonly maxAttempts: number;
  private readonly baseBackoffMs: number;
  private readonly onDeadLetter?: (entry: WebhookDeadLetter) => Promise<void> | void;
  private activeWorkers = 0;
  private coalescedCount = 0;
  private processedCount = 0;
  private idleResolvers: Array<() => void> = [];

  constructor(
    private readonly processor: (job: WebhookJob) => Promise<void>,
    options: WebhookCoalescerOptions = {},
  ) {
    this.maxConcurrency = Math.max(1, options.maxConcurrency ?? 2);
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 3);
    this.baseBackoffMs = Math.max(0, options.baseBackoffMs ?? 50);
    this.onDeadLetter = options.onDeadLetter;
  }

  enqueue(issueKey: string, eventType: string, rawPayload: Buffer): { coalesced: boolean } {
    const coalesced = this.pending.has(issueKey);
    if (coalesced) {
      this.coalescedCount += 1;
    }
    this.pending.set(issueKey, {
      issueKey,
      eventType,
      rawPayload,
      payloadHash: computeContentHash(rawPayload.toString('utf8')),
      enqueuedAt: Date.now(),
    });
    this.pump();
    return { coalesced };
  }

  getStats(): {
    pending: number;
    inFlight: number;
    activeWorkers: number;
    coalesced: number;
    processed: number;
    deadLetters: number;
  } {
    return {
      pending: this.pending.size,
      inFlight: this.inFlight.size,
      activeWorkers: this.activeWorkers,
      coalesced: this.coalescedCount,
      processed: this.processedCount,
      deadLetters: this.deadLetters.length,
    };
  }

  getDeadLetters(): readonly WebhookDeadLetter[] {
    return [...this.deadLetters];
  }

  async waitForIdle(): Promise<void> {
    if (this.pending.size === 0 && this.activeWorkers === 0) {
      return;
    }
    await new Promise<void>((resolve) => {
      this.idleResolvers.push(resolve);
    });
  }

  private pump(): void {
    while (this.activeWorkers < this.maxConcurrency && this.pending.size > 0) {
      const nextEntry = [...this.pending.entries()].find(([key]) => !this.inFlight.has(key));
      if (!nextEntry) {
        return;
      }
      const [issueKey, job] = nextEntry;
      this.pending.delete(issueKey);
      this.inFlight.add(issueKey);
      this.activeWorkers += 1;

      void this.runJob(job).finally(() => {
        this.inFlight.delete(issueKey);
        this.activeWorkers -= 1;
        this.pump();
        if (this.pending.size === 0 && this.activeWorkers === 0) {
          const resolvers = this.idleResolvers;
          this.idleResolvers = [];
          for (const resolve of resolvers) {
            resolve();
          }
        }
      });
    }
  }

  private async runJob(job: WebhookJob): Promise<void> {
    let lastError = 'Unknown error';
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        await this.processor(job);
        this.processedCount += 1;
        return;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < this.maxAttempts && this.baseBackoffMs > 0) {
          const delayMs = this.baseBackoffMs * 2 ** (attempt - 1);
          await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }

    const entry: WebhookDeadLetter = {
      issue_key: job.issueKey,
      event_type: job.eventType,
      payload_hash: job.payloadHash,
      attempts: this.maxAttempts,
      last_error: lastError,
      failed_at: new Date().toISOString(),
    };
    this.deadLetters.push(entry);
    await this.onDeadLetter?.(entry);
  }
}
