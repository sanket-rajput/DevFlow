import { Suspense, lazy, useEffect, useState } from 'react';
import {
  AppShell,
  Badge,
  Button,
  Section,
  SideNav,
  SideNavHeading,
  SideNavItem,
  SideNavSection,
  Spinner,
  Stack,
  StatusDot,
  Text,
  Theme,
  TopNav,
} from '@astryxdesign/core';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import {
  type MemoryReviewSnapshot,
  type OverviewSnapshot,
  fetchMemorySnapshot,
  fetchOverviewSnapshot,
  getInitialMemorySnapshot,
} from './api/devflowClient.js';

const OverviewPage = lazy(async () => ({
  default: (await import('./pages/OverviewPage.js')).OverviewPage,
}));
const ContractInspectorPage = lazy(async () => ({
  default: (await import('./pages/ContractInspectorPage.js')).ContractInspectorPage,
}));
const RagCitationLabPage = lazy(async () => ({
  default: (await import('./pages/RagCitationLabPage.js')).RagCitationLabPage,
}));
const MemoryReviewPage = lazy(async () => ({
  default: (await import('./pages/MemoryReviewPage.js')).MemoryReviewPage,
}));

type NavRoute = 'overview' | 'inspector' | 'rag' | 'memory';

function RouteLoadingFallback() {
  return (
    <Section padding={6}>
      <Stack direction="horizontal" gap={3} vAlign="center">
        <Spinner size="sm" label="Loading view" />
        <Text type="supporting">Loading view...</Text>
      </Stack>
    </Section>
  );
}

export function App() {
  const [mode, setMode] = useState<'dark' | 'light'>('dark');
  const [route, setRoute] = useState<NavRoute>('overview');
  const [overview, setOverview] = useState<OverviewSnapshot | null>(null);
  const [memory, setMemory] = useState<MemoryReviewSnapshot>(() => getInitialMemorySnapshot());

  useEffect(() => {
    void fetchOverviewSnapshot().then(setOverview);
    void fetchMemorySnapshot().then(setMemory);
  }, []);

  const staleCount = memory.edges.filter((edge) => edge.status === 'STALE_REVIEW').length;
  const pendingProposalCount = memory.proposals.filter((p) => p.status === 'PENDING').length;

  function handleDecideProposal(proposalId: string, decision: 'APPROVED' | 'REJECTED') {
    setMemory((prev) => ({
      ...prev,
      proposals: prev.proposals.map((item) =>
        item.id === proposalId ? { ...item, status: decision } : item,
      ),
    }));
  }

  return (
    <Theme theme={neutralTheme} mode={mode}>
      <AppShell
        variant="elevated"
        topNav={
          <TopNav
            label="DevFlow navigation"
            endContent={
              <Stack direction="horizontal" gap={3} vAlign="center">
                <Stack direction="horizontal" gap={1} vAlign="center">
                  <StatusDot
                    variant={overview?.mode === 'live' ? 'success' : 'warning'}
                    label={overview?.mode === 'live' ? 'Live telemetry' : 'Offline preview'}
                  />
                  <Text type="supporting">
                    {overview?.mode === 'live' ? 'Live' : 'Offline preview'}
                  </Text>
                </Stack>
                <Button
                  label={mode === 'dark' ? 'Light mode' : 'Dark mode'}
                  variant="ghost"
                  size="sm"
                  onClick={() => setMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                />
              </Stack>
            }
          />
        }
        sideNav={
          <SideNav header={<SideNavHeading heading="DevFlow" subheading="Context & Memory MCP" />}>
            <SideNavSection title="Telemetry">
              <SideNavItem
                label="Overview"
                isSelected={route === 'overview'}
                onClick={() => setRoute('overview')}
              />
              <SideNavItem
                label="Contract Inspector"
                isSelected={route === 'inspector'}
                onClick={() => setRoute('inspector')}
              />
              <SideNavItem
                label="RAG Citation Lab"
                isSelected={route === 'rag'}
                onClick={() => setRoute('rag')}
              />
              <SideNavItem
                label="Memory Review"
                isSelected={route === 'memory'}
                onClick={() => setRoute('memory')}
                endContent={
                  staleCount + pendingProposalCount > 0 ? (
                    <Badge variant="warning" label={staleCount + pendingProposalCount} />
                  ) : undefined
                }
              />
            </SideNavSection>
          </SideNav>
        }
      >
        <Suspense fallback={<RouteLoadingFallback />}>
          {route === 'overview' ? <OverviewPage snapshot={overview} /> : null}
          {route === 'inspector' ? <ContractInspectorPage /> : null}
          {route === 'rag' ? <RagCitationLabPage /> : null}
          {route === 'memory' ? (
            <MemoryReviewPage memory={memory} onDecideProposal={handleDecideProposal} />
          ) : null}
        </Suspense>
      </AppShell>
    </Theme>
  );
}
