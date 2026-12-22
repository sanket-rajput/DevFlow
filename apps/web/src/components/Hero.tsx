import { MCP_ENDPOINT } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';

const PIPELINE_STEPS = [
  { id: '01', label: 'Jira Key', detail: 'KAN-5 / DEV-142' },
  { id: '02', label: 'Gate Check', detail: 'Blockers & AC' },
  { id: '03', label: 'Agent Context', detail: 'Sanitized Contract' },
] as const;

export function Hero() {
  return (
    <section id="top" className="hero">
      <div className="container hero-grid">
        <aside className="hero-rail" aria-label="Specification metadata">
          <div className="hero-rail-title">MCP Server</div>
          <div>OAuth 2.1</div>
          <div>Spec 2026-07-28</div>
        </aside>

        <div>
          <h1 className="hero-title">Stop letting AI code unfinished Jira tickets.</h1>

          <p className="hero-sub">
            DevFlow is an MCP server that connects Claude, ChatGPT, Cursor, VS Code, and Claude Code
            to Jira. It verifies dependencies and acceptance criteria first, stopping your agent
            when a ticket is blocked or vague.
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

          <div className="pipeline-strip" aria-label="DevFlow context pipeline">
            {PIPELINE_STEPS.map((step, idx) => (
              <div key={step.id} className="pipeline-item">
                <div className="pipeline-node">
                  <span className="pipeline-step-id">{step.id}</span>
                  <div>
                    <div className="pipeline-label">{step.label}</div>
                    <div className="pipeline-detail">{step.detail}</div>
                  </div>
                </div>
                {idx < PIPELINE_STEPS.length - 1 ? (
                  <span className="pipeline-arrow" aria-hidden="true">
                    &rarr;
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
