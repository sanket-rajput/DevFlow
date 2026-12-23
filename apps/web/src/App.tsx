import { Suspense, lazy, useEffect, useState } from 'react';
import { ConnectWidget } from './components/ConnectWidget.js';
import { ContrastStrip } from './components/ContrastStrip.js';
import { ExplainerSection } from './components/ExplainerSection.js';
import { FaqSection } from './components/FaqSection.js';
import { Footer } from './components/Footer.js';
import { Hero } from './components/Hero.js';
import { HowItWorks } from './components/HowItWorks.js';
import { Navbar } from './components/Navbar.js';
import { ReadinessSandbox } from './components/ReadinessSandbox.js';
import { Reveal } from './components/Reveal.js';
import { SecurityGrid } from './components/SecurityGrid.js';
import { ToolMarquee } from './components/ToolMarquee.js';

const DashboardApp = lazy(async () => ({
  default: (await import('./DashboardApp.js')).DashboardApp,
}));

function isDashboardPath(pathname: string): boolean {
  return pathname === '/dashboard' || pathname.startsWith('/dashboard/');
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

  useEffect(() => {
    const onPopState = () => setShowDashboard(isDashboardPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (showDashboard) {
    return (
      <Suspense fallback={<DashboardLoading />}>
        <DashboardApp />
      </Suspense>
    );
  }

  return (
    <>
      <Navbar />
      <main>
        <Hero />
        <ToolMarquee />
        <Reveal>
          <ExplainerSection />
        </Reveal>
        <Reveal>
          <ContrastStrip />
        </Reveal>
        <Reveal>
          <ReadinessSandbox />
        </Reveal>
        <Reveal>
          <HowItWorks />
        </Reveal>
        <Reveal>
          <ConnectWidget />
        </Reveal>
        <Reveal>
          <SecurityGrid />
        </Reveal>
        <Reveal>
          <FaqSection />
        </Reveal>
      </main>
      <Footer />
    </>
  );
}
