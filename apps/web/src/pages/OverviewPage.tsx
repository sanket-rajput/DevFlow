import type { OverviewSnapshot, TelemetryEvent } from '../api/devflowClient.js';

interface OverviewPageProps {
  snapshot: OverviewSnapshot | null;
}

function eventChipClass(status: TelemetryEvent['status']): string {
  switch (status) {
    case 'INDEXED':
      return 'chip chip-ok';
    case 'DEDUPED':
      return 'chip chip-silver';
    case 'STALE_MARKED':
      return 'chip chip-quality';
  }
}

export function OverviewPage({ snapshot }: OverviewPageProps) {
  if (!snapshot) {
    return (
      <div className="ws-body">
        <p className="mono" style={{ color: 'var(--ink-3)', fontSize: 12 }}>
          Loading telemetry snapshot...
        </p>
      </div>
    );
  }

  const totalEdges = snapshot.active_memory_nodes + snapshot.stale_memory_edges;
  const freshMemoryPct =
    totalEdges > 0 ? Math.round((snapshot.active_memory_nodes / totalEdges) * 100) : 100;

  return (
    <div className="ws-body">
      <div className="ws-head">
        <h1>Telemetry overview</h1>
        <p>Ingestion lag, grounded pgvector index health, and progressive memory freshness.</p>
      </div>

      {snapshot.mode === 'offline' ? (
        <div className="banner b-quality">
          <div>
            <h2 className="banner-title">Offline snapshot mode</h2>
            <p className="banner-desc">
              Worker and MCP health endpoints are unreachable from this browser session. Displaying
              deterministic local fixture telemetry.
            </p>
          </div>
          <span className="chip chip-quality">Sample data</span>
        </div>
      ) : null}

      <div className="tile-grid">
        <div className="tile">
          <span className="tile-label">Sync lag</span>
          <span className="tile-value">{snapshot.sync_lag_seconds}s</span>
          <span className={`stat ${snapshot.webhook_health === 'HEALTHY' ? 'ok' : 'warn'}`}>
            <i aria-hidden="true" />
            <span>Webhook {snapshot.webhook_health}</span>
          </span>
        </div>

        <div className="tile">
          <span className="tile-label">Indexed issues</span>
          <span className="tile-value">{snapshot.indexed_issues}</span>
          <span className="tile-label mono">{snapshot.indexed_chunks} pgvector chunks</span>
        </div>

        <div className="tile">
          <span className="tile-label">Active memory nodes</span>
          <span className="tile-value">{snapshot.active_memory_nodes}</span>
          <span className={`stat ${snapshot.mcp_health === 'HEALTHY' ? 'ok' : 'warn'}`}>
            <i aria-hidden="true" />
            <span>{snapshot.mcp_health === 'HEALTHY' ? 'MCP connected' : 'Offline preview'}</span>
          </span>
        </div>

        <div className="tile">
          <span className="tile-label">Stale review edges</span>
          <span className="tile-value">{snapshot.stale_memory_edges}</span>
          <span
            className={`chip ${snapshot.stale_memory_edges > 0 ? 'chip-quality' : 'chip-ok'}`}
            style={{ width: 'fit-content' }}
          >
            {snapshot.stale_memory_edges > 0 ? 'Review required' : 'All fresh'}
          </span>
        </div>
      </div>

      <div className="dash-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="dash-panel-title">Memory freshness ratio</h2>
          <span className="mono" style={{ fontSize: 12, color: 'var(--ink-2)' }}>
            {freshMemoryPct}%
          </span>
        </div>
        <div
          className="meter"
          role="progressbar"
          aria-valuenow={freshMemoryPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Active versus stale memory nodes"
        >
          <div
            className={`meter-fill${freshMemoryPct < 75 ? ' warn' : ''}`}
            style={{ width: `${freshMemoryPct}%` }}
          />
        </div>
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
          Last watermark: {snapshot.last_synced_at}
        </span>
      </div>

      <div className="dash-panel">
        <h2 className="dash-panel-title">Recent webhook and sync events</h2>
        {snapshot.recent_events.length === 0 ? (
          <p className="frow-desc">No sync events recorded yet.</p>
        ) : (
          <div className="frow-list">
            {snapshot.recent_events.map((event) => (
              <div key={event.id} className="frow">
                <div className="frow-main">
                  <div className="frow-title mono">
                    {event.issue_key}: {event.event_type}
                  </div>
                  <div className="frow-desc">
                    {event.detail} ({event.timestamp})
                  </div>
                </div>
                <span className={eventChipClass(event.status)}>{event.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
