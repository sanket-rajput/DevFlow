import { useEffect, useRef, useState } from 'react';
import { GITHUB_URL } from '../data/sandboxFixtures.js';
import { type ThemeMode, applyTheme, getInitialTheme } from '../lib/theme.js';
import { ArrowUpRightIcon, CloseIcon, DevFlowMark, MenuIcon, MoonIcon, SunIcon } from './Icons.js';

type HealthState = 'CHECKING' | 'LIVE' | 'OFFLINE';

const SECTION_LINKS = [
  { id: 'demo', label: 'Demo', href: '#demo' },
  { id: 'how', label: 'Flow', href: '#how' },
  { id: 'connect', label: 'Connect', href: '#connect' },
  { id: 'security', label: 'Security', href: '#security' },
  { id: 'faq', label: 'FAQ', href: '#faq' },
] as const;

export function Navbar() {
  const [health, setHealth] = useState<HealthState>('CHECKING');
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [activeSection, setActiveSection] = useState<string>('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);

    fetch('/mcp/health', { signal: controller.signal })
      .then((res) => {
        const ct = res.headers.get('content-type') ?? '';
        if (!cancelled) {
          setHealth(res.ok && ct.includes('application/json') ? 'LIVE' : 'OFFLINE');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHealth('OFFLINE');
        }
      })
      .finally(() => window.clearTimeout(timer));

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) {
          setActiveSection(visible.target.id);
        }
      },
      { rootMargin: '-25% 0px -60% 0px', threshold: [0.1, 0.35, 0.6] },
    );

    SECTION_LINKS.forEach((link) => {
      const el = document.getElementById(link.id);
      if (el) {
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  function toggleTheme() {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  }

  const chipClass =
    health === 'LIVE'
      ? 'chip chip-ok'
      : health === 'OFFLINE'
        ? 'chip chip-tool'
        : 'chip chip-idle chip-run';

  return (
    <>
      <header className="navbar">
        <div
          className="scroll-progress"
          style={{ transform: `scaleX(${scrollPct})` }}
          aria-hidden="true"
        />
        <div className="container navbar-inner">
          <div className="brand-group">
            <a href="#top" className="brand-link">
              <span className="brand-mark">
                <DevFlowMark />
              </span>
              <span>DevFlow</span>
            </a>
            <span className={chipClass} aria-live="polite" title="Live /mcp/health status">
              <span className="dot" aria-hidden="true" />
              <span>{health}</span>
            </span>
          </div>

          <div className="nav-right">
            <nav className="nav-links" aria-label="Primary navigation">
              {SECTION_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={link.href}
                  className={`nav-link${activeSection === link.id ? ' active' : ''}`}
                  aria-current={activeSection === link.id ? 'true' : undefined}
                >
                  {link.label}
                </a>
              ))}
              <a href="/dashboard" className="nav-link">
                Dashboard
              </a>
              <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="nav-link">
                GitHub
                <ArrowUpRightIcon />
              </a>
            </nav>

            <div className="nav-utils">
              <button
                type="button"
                className="btn btn-icon btn-sm"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              >
                {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
              </button>

              <a href="#connect" className="btn btn-primary btn-sm nav-desktop-cta">
                Connect MCP
              </a>

              <button
                ref={menuButtonRef}
                type="button"
                className="btn btn-icon btn-sm menu-toggle"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-drawer"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                {menuOpen ? <CloseIcon /> : <MenuIcon />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {menuOpen ? (
        <nav id="mobile-nav-drawer" className="mobile-drawer" aria-label="Mobile navigation">
          {SECTION_LINKS.map((link) => (
            <a key={link.id} href={link.href} onClick={() => setMenuOpen(false)}>
              <span>{link.label}</span>
            </a>
          ))}
          <a href="/dashboard" onClick={() => setMenuOpen(false)}>
            <span>Dashboard</span>
            <ArrowUpRightIcon />
          </a>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}>
            <span>GitHub</span>
            <ArrowUpRightIcon />
          </a>
          <a
            href="#connect"
            className="btn btn-primary btn-md"
            style={{ marginTop: 8 }}
            onClick={() => setMenuOpen(false)}
          >
            Connect MCP
          </a>
        </nav>
      ) : null}
    </>
  );
}
