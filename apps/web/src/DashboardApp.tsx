import './dashboard-argus.css';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  type MemoryReviewSnapshot,
  type OverviewSnapshot,
  fetchMemorySnapshot,
  fetchOverviewSnapshot,
} from './api/devflowClient.js';
import { DevFlowMark, MoonIcon, SunIcon } from './components/Icons.js';
import { type ThemeMode, applyTheme, getInitialTheme } from './lib/theme.js';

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

const NAV_ITEMS: readonly { id: DashboardRoute; label: string; short: string }[] = [
  { id: 'overview', label: 'Overview', short: 'OV' },
  { id: 'contracts', label: 'Contract Inspector', short: 'CT' },
  { id: 'rag', label: 'RAG Citation Lab', short: 'RG' },
  { id: 'memory', label: 'Memory Queue', short: 'MQ' },
];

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
    <div className="ws-body">
      <p className="mono" style={{ color: 'var(--ink-3)', fontSize: 12 }}>
        Loading view...
      </p>
    </div>
  );
}

const EMPTY_MEMORY: MemoryReviewSnapshot = {
  nodes: [],
  edges: [],
  proposals: [],
};

export function DashboardApp() {
  const [route, setRoute] = useState<DashboardRoute>(() =>
    parseDashboardRoute(window.location.pathname),
  );
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [overview, setOverview] = useState<OverviewSnapshot | null>(null);
  const [memory, setMemory] = useState<MemoryReviewSnapshot>(EMPTY_MEMORY);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [nextOverview, nextMemory] = await Promise.all([
        fetchOverviewSnapshot(),
        fetchMemorySnapshot(),
      ]);
      setOverview(nextOverview);
      setMemory(nextMemory);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onPopState = () => setRoute(parseDashboardRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(next: DashboardRoute) {
    window.history.pushState({}, '', routePath(next));
    setRoute(next);
  }

  function toggleTheme() {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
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
  const queueBadgeCount =
    overview?.mode === 'live' ? staleCount : staleCount + pendingProposalCount;
  const activeItem = NAV_ITEMS.find((item) => item.id === route) ?? NAV_ITEMS[0];

  return (
    <div className="ide-app">
      <aside className="irail" aria-label="Primary tool rail">
        <div className="irail-top">
          <a href="/" className="irail-brand" title="Back to DevFlow Home">
            <DevFlowMark />
          </a>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`irail-btn mono${route === item.id ? ' active' : ''}`}
              title={item.label}
              aria-label={item.label}
              aria-current={route === item.id ? 'page' : undefined}
              onClick={() => navigate(item.id)}
              style={{ fontSize: 11, fontWeight: 600 }}
            >
              {item.short}
            </button>
          ))}
        </div>

        <div className="irail-bottom">
          <button
            type="button"
            className="irail-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </button>
        </div>
      </aside>

      <aside className="explorer" aria-label="Workspace explorer">
        <div className="ex-head">
          <div>
            <div className="ex-title">DevFlow</div>
            <div className="ex-sub">Telemetry console</div>
          </div>
          <span
            className={`chip ${
              overview?.mode === 'live'
                ? 'chip-ok'
                : overview === null
                  ? 'chip-idle chip-run'
                  : 'chip-quality'
            }`}
          >
            <span className="dot" aria-hidden="true" />
            <span>
              {overview?.mode === 'live' ? 'Live' : overview === null ? 'Sync' : 'Offline'}
            </span>
          </span>
        </div>

        <div className="ex-section">
          <div className="ex-label">Workspace</div>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ex-nav-item${route === item.id ? ' active' : ''}`}
              onClick={() => navigate(item.id)}
            >
              <span>{item.label}</span>
              {item.id === 'memory' && queueBadgeCount > 0 ? (
                <span className={`ex-count${staleCount > 0 ? ' warn' : ''}`}>
                  {queueBadgeCount}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        <div className="ex-meta">
          <span className="stat ok">
            <i aria-hidden="true" />
            <span>Write back disabled</span>
          </span>
          <a href="/" className="btn btn-sm" style={{ width: '100%' }}>
            Back to Home
          </a>
        </div>
      </aside>

      <div className="ws">
        <header className="ws-top">
          <div className="ws-top-left">
            <span className="ws-crumb">{activeItem?.label ?? 'Overview'}</span>
            <span
              className={`chip ${
                overview?.mode === 'live'
                  ? 'chip-ok'
                  : overview === null
                    ? 'chip-idle chip-run'
                    : 'chip-quality'
              }`}
            >
              <span className="dot" aria-hidden="true" />
              <span>
                {overview?.mode === 'live'
                  ? 'Live API'
                  : overview === null
                    ? 'Checking'
                    : 'Offline preview'}
              </span>
            </span>
          </div>

          <div className="ws-top-right">
            <button
              type="button"
              className="btn btn-sm"
              disabled={refreshing}
              onClick={() => void loadData()}
            >
              {refreshing ? 'Refreshing' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
            <a href="/" className="btn btn-ghost btn-sm">
              Home
            </a>
          </div>
        </header>

        <nav className="ws-mobile-tabs" aria-label="Dashboard sections">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="ide-tab"
              aria-selected={route === item.id}
              onClick={() => navigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <main style={{ minWidth: 0 }}>
          <Suspense fallback={<RouteLoadingFallback />}>
            {route === 'overview' ? <OverviewPage snapshot={overview} /> : null}
            {route === 'contracts' ? <ContractInspectorPage /> : null}
            {route === 'rag' ? <RagCitationLabPage /> : null}
            {route === 'memory' ? (
              <MemoryReviewPage memory={memory} onDecideProposal={handleDecideProposal} />
            ) : null}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
