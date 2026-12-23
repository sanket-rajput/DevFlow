export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSec: number;
  limit: number;
  remaining: number;
  resetSec: number;
}

/**
 * Pluggable rate-limit backend interface.
 * Single-node EC2 uses InMemorySlidingWindowLimiter; horizontal multi-replica
 * deployments can swap in a Redis-backed implementation with zero route changes.
 */
export interface RateLimitStore {
  allow(key: string): RateLimitDecision;
}

function addJitter(baseSeconds: number): number {
  const safeBase = Math.max(1, baseSeconds);
  const jitter = Math.floor(Math.random() * Math.max(1, Math.ceil(safeBase * 0.2)));
  return safeBase + jitter;
}

export class InMemorySlidingWindowLimiter implements RateLimitStore {
  private readonly buckets = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxPerWindow: number;
  private readonly jitterEnabled: boolean;

  constructor(maxPerWindow: number, windowMs = 60_000, jitterEnabled = true) {
    this.maxPerWindow = maxPerWindow;
    this.windowMs = windowMs;
    this.jitterEnabled = jitterEnabled;
  }

  allow(key: string): RateLimitDecision {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const recent = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxPerWindow) {
      const oldest = recent[0] ?? now;
      const baseRetry = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      const resetSec = Math.ceil((oldest + this.windowMs) / 1000);
      this.buckets.set(key, recent);
      return {
        allowed: false,
        retryAfterSec: this.jitterEnabled ? addJitter(baseRetry) : baseRetry,
        limit: this.maxPerWindow,
        remaining: 0,
        resetSec,
      };
    }

    recent.push(now);
    const oldest = recent[0] ?? now;
    const resetSec = Math.ceil((oldest + this.windowMs) / 1000);
    this.buckets.set(key, recent);
    if (this.buckets.size > 10_000) {
      for (const [k, list] of this.buckets.entries()) {
        if (list.every((ts) => ts <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }
    return {
      allowed: true,
      retryAfterSec: 0,
      limit: this.maxPerWindow,
      remaining: Math.max(0, this.maxPerWindow - recent.length),
      resetSec,
    };
  }
}

/**
 * Per-key concurrency cap protecting SSE stream churn and expensive vector tools.
 */
export class ConcurrencySemaphore {
  private readonly active = new Map<string, number>();

  constructor(private readonly maxConcurrentPerKey: number) {}

  tryAcquire(key: string): (() => void) | null {
    const current = this.active.get(key) ?? 0;
    if (current >= this.maxConcurrentPerKey) {
      return null;
    }
    this.active.set(key, current + 1);
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      const next = (this.active.get(key) ?? 1) - 1;
      if (next <= 0) {
        this.active.delete(key);
      } else {
        this.active.set(key, next);
      }
    };
  }

  currentCount(key: string): number {
    return this.active.get(key) ?? 0;
  }
}
