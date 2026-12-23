import { MCP_ENDPOINT } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';
import { LiveGateGraph } from './LiveGateGraph.js';

export function Hero() {
  return (
    <section id="top" className="hero">
      <div className="container hero-split">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <span className="dot" aria-hidden="true" />
            <span>MCP SERVER · OAUTH 2.1 · SPEC 2026-07-28</span>
          </div>
          <h1 className="hero-title">
            Stop letting AI code <span className="serif-accent">unfinished</span> Jira tickets.
          </h1>
          <p className="hero-sub">
            DevFlow is an MCP server that connects Claude, ChatGPT, Cursor, VS Code, and Claude Code
            to Jira. It checks blockers and acceptance criteria first, isolates untrusted ticket
            text, and halts coding when context is missing.
          </p>

          <div className="hero-actions">
            <a href="#connect" className="btn btn-primary btn-md">
              Connect in 15s
            </a>
            <a href="#demo" className="btn btn-md">
              Inspect sample gate
            </a>
          </div>

          <div className="endpoint-bar" aria-label="Production MCP endpoint">
            <span className="endpoint-prefix">MCP</span>
            <code className="endpoint-url">{MCP_ENDPOINT}</code>
            <CopyButton value={MCP_ENDPOINT} label="Copy" />
          </div>
        </div>

        <LiveGateGraph />
      </div>
    </section>
  );
}
