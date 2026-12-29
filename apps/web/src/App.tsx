import { Suspense, lazy, useEffect, useState } from 'react';
import { CommandGatePalette } from './components/CommandGatePalette.js';
import { ConnectWidget } from './components/ConnectWidget.js';
import { ExplainerSection } from './components/ExplainerSection.js';
import { FaqSection } from './components/FaqSection.js';
import { Footer } from './components/Footer.js';
import { Hero } from './components/Hero.js';
import { LiveMechanicsLab } from './components/LiveMechanicsLab.js';
import { Navbar } from './components/Navbar.js';
import { PipelineFlow } from './components/PipelineFlow.js';
import { Reveal } from './components/Reveal.js';
import { SecurityBento } from './components/SecurityBento.js';
import { ToolMarquee } from './components/ToolMarquee.js';
import type { SandboxTicket } from './data/sandboxFixtures.js';
import { updateRouteSeo } from './lib/seo.js';

const DashboardApp = lazy(async () => ({
  default: (await import('./DashboardApp.js')).DashboardApp,
}));

const DocsApp = lazy(async () => ({
  default: (await import('./DocsApp.js')).DocsApp,
}));

function isDashboardPath(pathname: string): boolean {
  return pathname === '/dashboard' || pathname.startsWith('/dashboard/');
}

function isDocsPath(pathname: string): boolean {
  return pathname === '/docs' || pathname.startsWith('/docs/');
}

function DashboardLoading() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--void)',
        color: 'var(--ink-2)',
        fontFamily: 'var(--mono)',
        fontSize: '12px',
      }}
    >
      Loading dashboard...
    </main>
  );
}

export function App() {
  const [showDashboard, setShowDashboard] = useState(() =>
    isDashboardPath(window.location.pathname),
  );
  const [showDocs, setShowDocs] = useState(() => isDocsPath(window.location.pathname));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [selectedTicketKey, setSelectedTicketKey] = useState<SandboxTicket['key']>('KAN-5');

  useEffect(() => {
    const onPopState = () => {
      setShowDashboard(isDashboardPath(window.location.pathname));
      setShowDocs(isDocsPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (showDashboard) {
      updateRouteSeo({
        title: 'DevFlow Dashboard',
        description: 'Internal DevFlow operational workspace.',
        canonicalPath: '/dashboard',
        robots: 'noindex, nofollow',
      });
      return;
    }
    if (showDocs) {
      return;
    }
    updateRouteSeo({
      title: 'DevFlow | Jira MCP Server with Readiness Gates and RAG',
      description:
        'Open source OAuth 2.1 Jira MCP server connecting Claude, ChatGPT, Cursor, and VS Code with readiness gates, untrusted text fencing, and cited pgvector RAG.',
      canonicalPath: '/',
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDashboard, showDocs]);

  if (showDashboard) {
    return (
      <Suspense fallback={<DashboardLoading />}>
        <DashboardApp />
      </Suspense>
    );
  }

  if (showDocs) {
    return (
      <Suspense fallback={<DashboardLoading />}>
        <DocsApp />
      </Suspense>
    );
  }

  return (
    <>
      <Navbar onOpenPalette={() => setPaletteOpen(true)} />
      <main>
        <Hero
          selectedTicketKey={selectedTicketKey}
          onSelectTicketKey={setSelectedTicketKey}
          onOpenPalette={() => setPaletteOpen(true)}
        />
        <ToolMarquee />
        <Reveal>
          <ExplainerSection />
        </Reveal>
        <Reveal>
          <LiveMechanicsLab
            selectedTicketKey={selectedTicketKey}
            onSelectTicketKey={setSelectedTicketKey}
          />
        </Reveal>
        <Reveal>
          <PipelineFlow />
        </Reveal>
        <Reveal>
          <SecurityBento />
        </Reveal>
        <Reveal>
          <ConnectWidget />
        </Reveal>
        <Reveal>
          <FaqSection />
        </Reveal>
      </main>
      <Footer />

      <CommandGatePalette
        isOpen={paletteOpen}
        selectedKey={selectedTicketKey}
        onSelectTicket={setSelectedTicketKey}
        onClose={() => setPaletteOpen(false)}
      />
    </>
  );
}
