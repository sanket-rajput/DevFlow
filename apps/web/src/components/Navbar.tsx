import { useEffect, useState } from 'react';
import { GITHUB_URL } from '../data/sandboxFixtures.js';
import { ArrowUpRightIcon, DevFlowMark } from './Icons.js';

type HealthState = 'checking' | 'live' | 'offline';

export function Navbar() {
  const [health, setHealth] = useState<HealthState>('checking');

  useEffect(() => {
    let active = true;
    fetch('/mcp/health', { signal: AbortSignal.timeout(4000) })
      .then((res) => {
        if (active) {
          setHealth(res.ok ? 'live' : 'offline');
        }
      })
      .catch(() => {
        if (active) {
          setHealth('offline');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const healthLabel = health === 'live' ? 'LIVE' : health === 'offline' ? 'OFFLINE' : 'CHECKING';

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <div className="brand-group">
          <a href="#top" className="brand-link" aria-label="DevFlow home">
            <DevFlowMark />
            <span>DevFlow</span>
          </a>
          <span
            className={`health-pill${health === 'live' ? ' live' : health === 'offline' ? ' offline' : ''}`}
            aria-live="polite"
            title="Live status from GET /mcp/health"
          >
            <span className="health-dot" aria-hidden="true" />
            <span>{healthLabel}</span>
          </span>
        </div>

        <div className="nav-right">
          <nav className="nav-links" aria-label="Primary navigation">
            <a href="#demo" className="nav-link">
              Demo
            </a>
            <a href="#connect" className="nav-link">
              Connect
            </a>
            <a href="#security" className="nav-link">
              Security
            </a>
            <a href="/dashboard" className="nav-link">
              Dashboard
            </a>
            <a href={GITHUB_URL} className="nav-link" target="_blank" rel="noopener noreferrer">
              <span>GitHub</span>
              <ArrowUpRightIcon />
            </a>
          </nav>

          <a href="#connect" className="btn btn-primary btn-sm">
            Connect MCP
          </a>
        </div>
      </div>
    </header>
  );
}
