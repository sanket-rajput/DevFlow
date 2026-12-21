import type { Logger } from '@devflow/shared';
import type { JiraSyncService } from './syncService.js';

export interface PollerStatus {
  enabled: boolean;
  interval_ms: number;
  projects: string[];
  running: boolean;
  last_run_at: string | null;
  last_error: string | null;
  runs_completed: number;
  skipped_overlaps: number;
}

/**
 * Overlap-guarded incremental polling scheduler using Jira REST v3 `/search/jql`.
 * Disabled when `intervalMs <= 0` or no projects are configured. Uses `.unref()`
 * so timers never block graceful shutdown or Vitest completion.
 */
export class JiraPollingScheduler {
  private readonly syncService: JiraSyncService;
  private readonly projects: string[];
  private readonly intervalMs: number;
  private readonly logger: Logger | null;
  private timer: NodeJS.Timeout | null = null;
  private inFlight = false;
  private lastRunAt: string | null = null;
  private lastError: string | null = null;
  private runsCompleted = 0;
  private skippedOverlaps = 0;

  constructor(params: {
    syncService: JiraSyncService;
    projects: readonly string[];
    intervalMs: number;
    logger?: Logger | null;
  }) {
    this.syncService = params.syncService;
    this.projects = [...params.projects];
    this.intervalMs = params.intervalMs;
    this.logger = params.logger ?? null;
  }

  isEnabled(): boolean {
    return (
      this.intervalMs > 0 && this.projects.length > 0 && this.syncService.getJiraClient() !== null
    );
  }

  getStatus(): PollerStatus {
    return {
      enabled: this.isEnabled(),
      interval_ms: this.intervalMs,
      projects: [...this.projects],
      running: this.inFlight,
      last_run_at: this.lastRunAt,
      last_error: this.lastError,
      runs_completed: this.runsCompleted,
      skipped_overlaps: this.skippedOverlaps,
    };
  }

  async runOnce(): Promise<{ skipped: boolean; syncedIssues: number }> {
    if (!this.isEnabled()) {
      return { skipped: true, syncedIssues: 0 };
    }
    if (this.inFlight) {
      this.skippedOverlaps += 1;
      this.logger?.warn('poll_skipped_overlap', { projects: this.projects });
      return { skipped: true, syncedIssues: 0 };
    }

    this.inFlight = true;
    let syncedIssues = 0;
    try {
      const watermark = this.syncService.getSyncWatermark() ?? undefined;
      for (const projectKey of this.projects) {
        const results = await this.syncService.backfillProject(projectKey, watermark);
        syncedIssues += results.length;
      }
      this.lastRunAt = new Date().toISOString();
      this.lastError = null;
      this.runsCompleted += 1;
      this.logger?.info('poll_completed', {
        projects: this.projects,
        synced_issues: syncedIssues,
        watermark: this.syncService.getSyncWatermark(),
      });
      return { skipped: false, syncedIssues };
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'Unknown polling error';
      this.logger?.error('poll_failed', {
        projects: this.projects,
        error: this.lastError,
      });
      return { skipped: false, syncedIssues };
    } finally {
      this.inFlight = false;
    }
  }

  start(): boolean {
    if (!this.isEnabled() || this.timer) {
      return false;
    }
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.intervalMs);
    this.timer.unref();
    this.logger?.info('poll_scheduler_started', {
      interval_ms: this.intervalMs,
      projects: this.projects,
    });
    return true;
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger?.info('poll_scheduler_stopped', { runs_completed: this.runsCompleted });
    }
  }
}
