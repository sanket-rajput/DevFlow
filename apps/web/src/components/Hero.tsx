import { MCP_ENDPOINT } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';

export function Hero() {
  return (
    <section id="top" className="hero">
      <div className="container">
        <div className="eyebrow-pill">
          <span className="eyebrow-dot" aria-hidden="true" />
          <span>OAuth 2.1 · MCP Auth 2026-07-28 · Zero token leakage</span>
        </div>

        <h1 className="hero-title">Stop letting AI code unfinished Jira tickets.</h1>

        <p className="hero-sub">
          DevFlow is an MCP server connecting Claude, ChatGPT, Cursor, and VS Code to Jira. It
          checks dependencies and acceptance criteria first, stopping your agent when a ticket is
          blocked or vague.
        </p>

        <div className="hero-actions">
          <a href="#connect" className="btn btn-primary btn-md">
            Connect in 15s
          </a>
          <a href="#demo" className="btn btn-ghost btn-md">
            Try live sandbox
          </a>
        </div>

        <div className="endpoint-bar" aria-label="DevFlow MCP server endpoint">
          <span className="endpoint-prefix">MCP</span>
          <span className="endpoint-url">{MCP_ENDPOINT}</span>
          <CopyButton value={MCP_ENDPOINT} label="Copy URL" />
        </div>
      </div>
    </section>
  );
}
