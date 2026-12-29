import { useEffect, useState } from 'react';
import { CopyButton } from './components/CopyButton.js';
import {
  ArrowUpRightIcon,
  CloseIcon,
  DevFlowMark,
  MenuIcon,
  MoonIcon,
  SunIcon,
} from './components/Icons.js';
import { CodeGutter } from './components/JsonHighlight.js';
import {
  AGENT_RULES_SNIPPET,
  CLIENT_QUICKSTART,
  DOC_NAV_ITEMS,
  DOC_TOOL_SPECS,
  type DocPageId,
  EFFICIENT_WORKFLOW_STEPS,
  ENDPOINT_REFERENCE,
  SECURITY_CONTROLS_DOCS,
} from './data/docsData.js';
import { GITHUB_URL, MCP_ENDPOINT } from './data/sandboxFixtures.js';
import { type ThemeMode, applyTheme, getInitialTheme } from './lib/theme.js';
import { updateRouteSeo } from './lib/seo.js';
import './docs.css';

function parseDocPage(pathname: string): DocPageId {
  const clean = pathname.replace(/\/+$/, '');
  if (clean === '/docs/quickstart') return 'quickstart';
  if (clean === '/docs/workflows') return 'workflows';
  if (clean === '/docs/tools') return 'tools';
  if (clean === '/docs/security') return 'security';
  return 'overview';
}

export function DocsApp() {
  const [page, setPage] = useState<DocPageId>(() => parseDocPage(window.location.pathname));
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onPopState = () => setPage(parseDocPage(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const meta = DOC_NAV_ITEMS.find((item) => item.id === page) ?? DOC_NAV_ITEMS[0];
    if (meta) {
      updateRouteSeo({
        title: `${meta.label} | DevFlow Jira MCP Docs`,
        description: meta.shortDesc,
        canonicalPath: meta.path,
      });
    }
  }, [page]);

  function navigate(nextId: DocPageId, path: string) {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setPage(nextId);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toggleTheme() {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  }

  const currentIdx = Math.max(
    0,
    DOC_NAV_ITEMS.findIndex((item) => item.id === page),
  );
  const prevDoc = currentIdx > 0 ? DOC_NAV_ITEMS[currentIdx - 1] : null;
  const nextDoc = currentIdx < DOC_NAV_ITEMS.length - 1 ? DOC_NAV_ITEMS[currentIdx + 1] : null;

  return (
    <div className="docs-shell">
      <header className="docs-topbar">
        <div className="container docs-topbar-inner">
          <div className="docs-brand-row">
            <a href="/" className="brand-link">
              <span className="brand-mark">
                <DevFlowMark />
              </span>
              <span>DevFlow</span>
            </a>
            <span className="mono docs-tag">DOCS</span>
          </div>

          <div className="docs-top-actions">
            <a href="/" className="btn btn-sm btn-ghost">
              Home
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="btn btn-sm btn-ghost">
              GitHub
              <ArrowUpRightIcon />
            </a>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
            <button
              type="button"
              className="btn btn-icon btn-sm docs-mobile-menu-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? 'Close docs menu' : 'Open docs menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>
      </header>

      <div className="docs-layout">
        <aside className={`docs-sidebar${menuOpen ? ' is-open' : ''}`} aria-label="Documentation">
          <span className="docs-side-label">Documentation</span>
          {DOC_NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`docs-nav-btn${page === item.id ? ' is-active' : ''}`}
              aria-current={page === item.id ? 'page' : undefined}
              onClick={() => navigate(item.id, item.path)}
            >
              <span>{item.label}</span>
            </button>
          ))}

          <div className="docs-side-meta">
            <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-3)' }}>
              MCP Endpoint
            </span>
            <code className="mono" style={{ fontSize: 11, wordBreak: 'break-all' }}>
              {MCP_ENDPOINT}
            </code>
            <CopyButton value={MCP_ENDPOINT} label="Copy URL" />
          </div>
        </aside>

        <main className="docs-content" key={page}>
          {page === 'overview' ? (
            <>
              <div className="docs-hero">
                <span className="section-coord">DOCS // OVERVIEW</span>
                <h1 className="docs-h1">
                  Use DevFlow <em>cleanly.</em>
                </h1>
                <p className="docs-lead">
                  DevFlow sits between Jira Cloud and your AI coding agent over OAuth 2.1 MCP. It
                  verifies dependencies and acceptance criteria before code edits start.
                </p>
              </div>

              <div className="docs-callout">
                <strong>Golden rule</strong>
                Always run <code>reveal_seed</code> and <code>verify_ticket_readiness</code> before
                editing repository files. Halt immediately on <code>BLOCKED</code> and ask for
                missing fields on <code>AMBIGUOUS</code>.
              </div>

              <div className="docs-card-grid">
                {DOC_NAV_ITEMS.filter((item) => item.id !== 'overview').map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="docs-link-card"
                    onClick={() => navigate(item.id, item.path)}
                  >
                    <strong>{item.label}</strong>
                    <span>{item.shortDesc}</span>
                  </button>
                ))}
              </div>

              <div>
                <h2 className="docs-h2">DevFlow vs. General Jira MCP</h2>
                <div className="docs-table-scroll">
                  <table className="docs-param-table">
                    <thead>
                      <tr>
                        <th>Capability</th>
                        <th>DevFlow Jira MCP</th>
                        <th>Raw Ticket Paste / General CRUD MCP</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>
                          <strong>Readiness gate</strong>
                        </td>
                        <td>ALLOW_CODING, HALT_CODING, ASK_CLARIFICATION</td>
                        <td>No dependency or criteria check</td>
                      </tr>
                      <tr>
                        <td>
                          <strong>Prompt injection fence</strong>
                        </td>
                        <td>ADF scrubbed and wrapped in &lt;untrusted_jira_text&gt;</td>
                        <td>Raw Jira text mixed with prompt</td>
                      </tr>
                      <tr>
                        <td>
                          <strong>Grounded RAG abstention</strong>
                        </td>
                        <td>ACL before LIMIT, INSUFFICIENT_JIRA_CONTEXT</td>
                        <td>May guess when context is weak</td>
                      </tr>
                      <tr>
                        <td>
                          <strong>Stale memory invalidation</strong>
                        </td>
                        <td>Marks edges STALE_REVIEW on ticket hash change</td>
                        <td>Static notes drift silently</td>
                      </tr>
                      <tr>
                        <td>
                          <strong>Default write policy</strong>
                        </td>
                        <td>Read only (ENABLE_JIRA_WRITEBACK=false)</td>
                        <td>Often allows direct writes</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

          {page === 'quickstart' ? (
            <>
              <div className="docs-hero">
                <span className="section-coord">DOCS // QUICKSTART</span>
                <h1 className="docs-h1">
                  Connect in <em>15 seconds.</em>
                </h1>
                <p className="docs-lead">
                  Automatic RFC 9728 and RFC 8414 discovery means zero manual client IDs for Claude,
                  ChatGPT, Cursor, OpenCode, and VS Code.
                </p>
              </div>

              <div className="docs-callout">
                <strong>Hosted connectors (Claude and ChatGPT)</strong>
                Paste <code>{MCP_ENDPOINT}</code> into Settings, Connectors, keep Authentication set
                to OAuth, and approve Jira access once on the consent screen.
              </div>

              <div className="docs-step-list">
                {CLIENT_QUICKSTART.map((client) => (
                  <article key={client.id} className="code-wrap">
                    <div className="code-head">
                      <span>
                        {client.name} · {client.mode}
                      </span>
                      <CopyButton value={client.code} label="Copy" />
                    </div>
                    <CodeGutter code={client.code} />
                  </article>
                ))}
              </div>

              <div className="docs-callout is-warn">
                <strong>First prompt to verify setup</strong>
                <code>Call connect_jira_check, then reveal_seed on KAN-5.</code>
              </div>
            </>
          ) : null}

          {page === 'workflows' ? (
            <>
              <div className="docs-hero">
                <span className="section-coord">DOCS // PLAYBOOK</span>
                <h1 className="docs-h1">
                  Use MCP <em>efficiently.</em>
                </h1>
                <p className="docs-lead">
                  Progressive reveal, strict similarity cutoffs, and concise session memory keep
                  token usage small and prevent wasted edits on blocked tickets.
                </p>
              </div>

              <div className="docs-step-list">
                {EFFICIENT_WORKFLOW_STEPS.map((step) => (
                  <article key={step.num} className="docs-step-card">
                    <div className="docs-step-top">
                      <span className="docs-step-num">{step.num}</span>
                      <h2 className="docs-step-title">{step.title}</h2>
                    </div>
                    <p className="docs-step-why">{step.why}</p>
                    <div className="code-wrap">
                      <div className="code-head">
                        <span>Tool call</span>
                        <CopyButton value={step.call} label="Copy" />
                      </div>
                      <CodeGutter code={step.call} />
                    </div>
                  </article>
                ))}
              </div>

              <div>
                <h2 className="docs-h2">Drop into AGENTS.md or CLAUDE.md</h2>
                <div className="code-wrap">
                  <div className="code-head">
                    <span>Recommended agent rules</span>
                    <CopyButton value={AGENT_RULES_SNIPPET} label="Copy rules" />
                  </div>
                  <CodeGutter code={AGENT_RULES_SNIPPET} />
                </div>
              </div>
            </>
          ) : null}

          {page === 'tools' ? (
            <>
              <div className="docs-hero">
                <span className="section-coord">DOCS // REFERENCE</span>
                <h1 className="docs-h1">
                  7 MCP <em>tools.</em>
                </h1>
                <p className="docs-lead">
                  Exact parameter schemas, required OAuth scopes, and security guardrails mirrored
                  from <code>apps/mcp-server/src/server.ts</code>.
                </p>
              </div>

              <div className="docs-step-list">
                {DOC_TOOL_SPECS.map((tool) => (
                  <article key={tool.name} className="docs-tool-card">
                    <div className="docs-tool-head">
                      <span className="docs-tool-name">{tool.name}</span>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span className="chip chip-lime mono">{tool.scope}</span>
                        <span className="chip chip-silver mono">{tool.tier}</span>
                      </div>
                    </div>

                    <div className="docs-tool-body">
                      <p className="docs-tool-summary">{tool.summary}</p>

                      {tool.params.length > 0 ? (
                        <div className="docs-table-scroll">
                          <table className="docs-param-table">
                            <thead>
                              <tr>
                                <th>Parameter</th>
                                <th>Type</th>
                                <th>Required</th>
                                <th>Notes</th>
                              </tr>
                            </thead>
                            <tbody>
                              {tool.params.map((p) => (
                                <tr key={p.name}>
                                  <td className="mono">
                                    <strong>{p.name}</strong>
                                  </td>
                                  <td className="mono">{p.type}</td>
                                  <td className="mono">{p.required ? 'yes' : 'no'}</td>
                                  <td>{p.note}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}

                      <div className="code-wrap">
                        <div className="code-head">
                          <span>Example input</span>
                          <CopyButton value={tool.example} label="Copy" />
                        </div>
                        <CodeGutter code={tool.example} />
                      </div>

                      <p className="docs-guard-line">{tool.guardNote}</p>
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : null}

          {page === 'security' ? (
            <>
              <div className="docs-hero">
                <span className="section-coord">DOCS // SECURITY</span>
                <h1 className="docs-h1">
                  Built to <em>fail closed.</em>
                </h1>
                <p className="docs-lead">
                  Write back is disabled by default under <code>ENABLE_JIRA_WRITEBACK=false</code>.
                  Credentials never enter JWTs, logs, or model context.
                </p>
              </div>

              <div className="docs-card-grid">
                {SECURITY_CONTROLS_DOCS.map((item) => (
                  <article key={item.title} className="docs-step-card">
                    <h2 className="docs-step-title">{item.title}</h2>
                    <p className="docs-step-why">{item.detail}</p>
                    <a href={item.url} target="_blank" rel="noreferrer" className="proof-link">
                      <span>{item.file}</span>
                      <ArrowUpRightIcon />
                    </a>
                  </article>
                ))}
              </div>

              <div>
                <h2 className="docs-h2">HTTP and Discovery Endpoints</h2>
                <div className="docs-table-scroll">
                  <table className="docs-param-table">
                    <thead>
                      <tr>
                        <th>Path</th>
                        <th>Method</th>
                        <th>Purpose</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ENDPOINT_REFERENCE.map((ep) => (
                        <tr key={ep.path}>
                          <td className="mono">
                            <strong>{ep.path}</strong>
                          </td>
                          <td className="mono">{ep.method}</td>
                          <td>{ep.desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

          <nav className="docs-pager" aria-label="Documentation pagination">
            {prevDoc ? (
              <button
                type="button"
                className="docs-pager-btn"
                onClick={() => navigate(prevDoc.id, prevDoc.path)}
              >
                <span className="docs-pager-lbl">Previous</span>
                <span className="docs-pager-title">{prevDoc.label}</span>
              </button>
            ) : (
              <span />
            )}
            {nextDoc ? (
              <button
                type="button"
                className="docs-pager-btn is-next"
                onClick={() => navigate(nextDoc.id, nextDoc.path)}
              >
                <span className="docs-pager-lbl">Next</span>
                <span className="docs-pager-title">{nextDoc.label}</span>
              </button>
            ) : null}
          </nav>
        </main>
      </div>
    </div>
  );
}
