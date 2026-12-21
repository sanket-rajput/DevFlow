import {
  Banner,
  Card,
  Grid,
  Heading,
  Item,
  List,
  ProgressBar,
  Section,
  Stack,
  StatusDot,
  Text,
  Token,
} from '@astryxdesign/core';
import type { OverviewSnapshot, TelemetryEvent } from '../api/devflowClient.js';

interface OverviewPageProps {
  snapshot: OverviewSnapshot | null;
}

function eventStatusColor(status: TelemetryEvent['status']): 'green' | 'blue' | 'orange' {
  switch (status) {
    case 'INDEXED':
      return 'green';
    case 'DEDUPED':
      return 'blue';
    case 'STALE_MARKED':
      return 'orange';
  }
}

export function OverviewPage({ snapshot }: OverviewPageProps) {
  if (!snapshot) {
    return (
      <Section padding={6}>
        <Text type="supporting">Loading DevFlow telemetry snapshot...</Text>
      </Section>
    );
  }

  const totalEdges = snapshot.active_memory_nodes + snapshot.stale_memory_edges;
  const freshMemoryPct =
    totalEdges > 0 ? Math.round((snapshot.active_memory_nodes / totalEdges) * 100) : 100;

  return (
    <Stack gap={5} padding={6}>
      <Stack gap={1}>
        <Heading level={1}>Telemetry Overview</Heading>
        <Text type="supporting">
          Live ingestion lag, grounded pgvector index health, and progressive memory freshness.
        </Text>
      </Stack>

      {snapshot.mode === 'offline' ? (
        <Banner
          status="info"
          title="Offline Snapshot Mode"
          description="Worker (:3002) and MCP HTTP (:3001) health endpoints are unreachable. Showing deterministic local fixture telemetry."
        />
      ) : null}

      <Grid columns={{ minWidth: 200, max: 4 }} gap={4}>
        <Card padding={4}>
          <Stack gap={2}>
            <Text type="supporting">Sync Lag</Text>
            <Text type="display-2" hasTabularNumbers>
              {snapshot.sync_lag_seconds}s
            </Text>
            <Stack direction="horizontal" gap={2} vAlign="center">
              <StatusDot
                variant={snapshot.webhook_health === 'HEALTHY' ? 'success' : 'warning'}
                label={snapshot.webhook_health}
              />
              <Text type="supporting">Webhook: {snapshot.webhook_health}</Text>
            </Stack>
          </Stack>
        </Card>

        <Card padding={4}>
          <Stack gap={2}>
            <Text type="supporting">Indexed Issues</Text>
            <Text type="display-2" hasTabularNumbers>
              {snapshot.indexed_issues}
            </Text>
            <Text type="supporting">{snapshot.indexed_chunks} pgvector chunks (384-dim)</Text>
          </Stack>
        </Card>

        <Card padding={4}>
          <Stack gap={2}>
            <Text type="supporting">Active Memory Nodes</Text>
            <Text type="display-2" hasTabularNumbers>
              {snapshot.active_memory_nodes}
            </Text>
            <Text type="supporting">
              MCP server: {snapshot.mcp_health === 'HEALTHY' ? 'Connected' : 'Offline preview'}
            </Text>
          </Stack>
        </Card>

        <Card padding={4}>
          <Stack gap={2}>
            <Text type="supporting">Stale Review Edges</Text>
            <Text type="display-2" hasTabularNumbers>
              {snapshot.stale_memory_edges}
            </Text>
            <Token
              label={snapshot.stale_memory_edges > 0 ? 'REVIEW REQUIRED' : 'ALL FRESH'}
              color={snapshot.stale_memory_edges > 0 ? 'orange' : 'green'}
              size="sm"
            />
          </Stack>
        </Card>
      </Grid>

      <Card padding={4}>
        <Stack gap={3}>
          <Heading level={2}>Memory Freshness Ratio</Heading>
          <ProgressBar
            label="Active vs STALE_REVIEW memory nodes"
            value={freshMemoryPct}
            max={100}
            hasValueLabel
            variant={freshMemoryPct >= 75 ? 'success' : 'warning'}
          />
          <Text type="supporting">Last watermark: {snapshot.last_synced_at}</Text>
        </Stack>
      </Card>

      <Card padding={4}>
        <Stack gap={3}>
          <Heading level={2}>Recent Webhook & Sync Events</Heading>
          <List hasDividers edge="flush">
            {snapshot.recent_events.map((event) => (
              <Item
                key={event.id}
                label={`${event.issue_key} — ${event.event_type}`}
                description={`${event.detail} (${event.timestamp})`}
                endContent={
                  <Token label={event.status} color={eventStatusColor(event.status)} size="sm" />
                }
              />
            ))}
          </List>
        </Stack>
      </Card>
    </Stack>
  );
}
