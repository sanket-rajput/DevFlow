import { Suspense, lazy, useEffect, useState } from 'react';
import { ConnectWidget } from './components/ConnectWidget.js';
import { Footer } from './components/Footer.js';
import { Hero } from './components/Hero.js';
import { Navbar } from './components/Navbar.js';
import { ReadinessSandbox } from './components/ReadinessSandbox.js';
import { SecurityGrid } from './components/SecurityGrid.js';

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
        background: '#050505',
        color: '#a1a1aa',
        fontFamily: 'var(--font-mono)',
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
        <ReadinessSandbox />
        <ConnectWidget />
        <SecurityGrid />
      </main>
      <Footer />
    </>
  );
}
