import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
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

type DashboardRoute = 'overview' | 'contracts' | 'rag' | 'memory';

function parseDashboardRoute(pathname: string): DashboardRoute {
  if (pathname.startsWith('/dashboard/contracts')) {
    return 'contracts';
  }
  if (pathname.startsWith('/dashboard/rag')) {
    return 'rag';
  }
  if (pathname.startsWith('/dashboard/memory')) {
    return 'memory';
  }
  return 'overview';
}

function routePath(route: DashboardRoute): string {
  return route === 'overview' ? '/dashboard' : `/dashboard/${route}`;
}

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

export function DashboardApp() {
  const [route, setRoute] = useState<DashboardRoute>(() =>
    parseDashboardRoute(window.location.pathname),
  );
  const [overview, setOverview] = useState<OverviewSnapshot | null>(null);
  const [memory, setMemory] = useState<MemoryReviewSnapshot>(() => getInitialMemorySnapshot());

  useEffect(() => {
    void fetchOverviewSnapshot().then(setOverview);
    void fetchMemorySnapshot().then(setMemory);
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(parseDashboardRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(next: DashboardRoute) {
    window.history.pushState({}, '', routePath(next));
    setRoute(next);
  }

  function handleDecideProposal(proposalId: string, decision: 'APPROVED' | 'REJECTED') {
    setMemory((prev) => ({
      ...prev,
      proposals: prev.proposals.map((item) =>
        item.id === proposalId ? { ...item, status: decision } : item,
      ),
    }));
  }

  const staleCount = memory.edges.filter((edge) => edge.status === 'STALE_REVIEW').length;
  const pendingProposalCount = memory.proposals.filter((p) => p.status === 'PENDING').length;

  return (
    <Theme theme={neutralTheme} mode="dark">
      <div
        style={{
          minHeight: '100vh',
          background: '#050505',
          color: '#fafafa',
        }}
      >
        <AppShell
          variant="elevated"
          topNav={
            <TopNav
              label="DevFlow dashboard navigation"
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
                    label="Back to Home"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      window.location.assign('/');
                    }}
                  />
                </Stack>
              }
            />
          }
          sideNav={
            <SideNav header={<SideNavHeading heading="DevFlow" subheading="Telemetry Console" />}>
              <SideNavSection title="Workspace">
                <SideNavItem
                  label="Overview"
                  isSelected={route === 'overview'}
                  onClick={() => navigate('overview')}
                />
                <SideNavItem
                  label="Contract Inspector"
                  isSelected={route === 'contracts'}
                  onClick={() => navigate('contracts')}
                />
                <SideNavItem
                  label="RAG Citation Lab"
                  isSelected={route === 'rag'}
                  onClick={() => navigate('rag')}
                />
                <SideNavItem
                  label="Memory Queue"
                  isSelected={route === 'memory'}
                  onClick={() => navigate('memory')}
                  endContent={
                    staleCount + pendingProposalCount > 0 ? (
                      <Badge
                        label={String(staleCount + pendingProposalCount)}
                        variant={staleCount > 0 ? 'warning' : 'neutral'}
                      />
                    ) : undefined
                  }
                />
              </SideNavSection>
            </SideNav>
          }
        >
          <Suspense fallback={<RouteLoadingFallback />}>
            {route === 'overview' ? <OverviewPage snapshot={overview} /> : null}
            {route === 'contracts' ? <ContractInspectorPage /> : null}
            {route === 'rag' ? <RagCitationLabPage /> : null}
            {route === 'memory' ? (
              <MemoryReviewPage memory={memory} onDecideProposal={handleDecideProposal} />
            ) : null}
          </Suspense>
        </AppShell>
      </div>
    </Theme>
  );
}
