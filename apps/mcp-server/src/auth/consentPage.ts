function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface ConsentPageParams {
  clientName: string;
  redirectHost: string;
  scopes: string[];
  stateToken: string;
  atlassianAuthUrl: string | null;
  errorMessage?: string;
  defaultJiraBaseUrl?: string;
}

const SCOPE_DESCRIPTIONS: Record<string, string> = {
  'jira:read': 'Read sanitized contracts, blockers, and RAG citations',
  'memory:write': 'Record verified decisions and gotchas from coding sessions',
  offline_access: 'Issue rotating refresh tokens for persistent connectors',
};

/**
 * Renders the DevFlow OAuth 2.1 consent screen aligned with the Argus Instrument
 * design system (dual Light/Dark neutral greyscale tokens, --iris accent,
 * Geist + Geist Mono, rounded iris gate mark, zero external JS, zero prose dashes).
 * All dynamic values are strictly HTML-escaped to prevent XSS.
 */
export function renderConsentPage(params: ConsentPageParams): string {
  const scopeItems = params.scopes
    .map((scope) => {
      const desc = SCOPE_DESCRIPTIONS[scope];
      const descHtml = desc ? `<span class="scope-desc">${escapeHtml(desc)}</span>` : '';
      return `<li class="scope-item"><code class="scope-pill">${escapeHtml(scope)}</code>${descHtml}</li>`;
    })
    .join('');

  const errorBanner = params.errorMessage
    ? `<div class="error" role="alert">${escapeHtml(params.errorMessage)}</div>`
    : '';

  const atlassianButton = params.atlassianAuthUrl
    ? `<a class="btn-primary" href="${escapeHtml(params.atlassianAuthUrl)}">Continue with Atlassian Jira (OAuth 2.0)</a>
       <div class="divider"><span>or connect with a Jira API token (BYOK)</span></div>`
    : `<div class="note">Enter your Jira Cloud credentials below. DevFlow verifies them live against <code>/rest/api/3/myself</code> and encrypts them with <strong>AES-256-GCM</strong>. They are never sent to the AI client.</div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Connect Jira | DevFlow MCP</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      color-scheme: light;
      --rail: #f8f8f7;
      --void: #ffffff;
      --panel: #ffffff;
      --raised: #f8f8f7;
      --line: #e3e3df;
      --line-2: #d6d6d1;
      --ink: #1a1a1c;
      --ink-2: #5a5a62;
      --ink-3: #686872;
      --iris: #4e5ae0;
      --iris-bright: #3c48ce;
      --iris-dim: rgba(78, 90, 224, 0.09);
      --iris-line: rgba(78, 90, 224, 0.34);
      --on-accent: #ffffff;
      --ok: #15804f;
      --ok-dim: rgba(21, 128, 79, 0.09);
      --ok-line: rgba(21, 128, 79, 0.34);
      --tool: #d2352f;
      --tool-dim: rgba(210, 53, 47, 0.08);
      --tool-line: rgba(210, 53, 47, 0.36);
      --display: 'Bricolage Grotesque', 'Space Grotesk', system-ui, sans-serif;
      --serif: 'Instrument Serif', Georgia, serif;
      --sans: 'Space Grotesk', -apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', sans-serif;
      --mono: 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Monaco, Consolas, monospace;
      --r-chip: 5px;
      --r-ctl: 7px;
      --r-panel: 10px;
      --ease: cubic-bezier(0.22, 0.61, 0.36, 1);
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme='light']) {
        color-scheme: dark;
        --rail: #202022;
        --void: #1a1a1c;
        --panel: #202023;
        --raised: #26262a;
        --line: #2a2a2e;
        --line-2: #34343a;
        --ink: #ececef;
        --ink-2: #a6a6ad;
        --ink-3: #8c8c96;
        --iris: #6e79f2;
        --iris-bright: #98a0ff;
        --iris-dim: rgba(110, 121, 242, 0.14);
        --iris-line: rgba(110, 121, 242, 0.38);
        --on-accent: #0b0b0c;
        --ok: #3fb984;
        --ok-dim: rgba(63, 185, 132, 0.12);
        --ok-line: rgba(63, 185, 132, 0.36);
        --tool: #f0524d;
        --tool-dim: rgba(240, 82, 77, 0.12);
        --tool-line: rgba(240, 82, 77, 0.4);
      }
    }
    :root[data-theme='dark'] {
      color-scheme: dark;
      --rail: #202022;
      --void: #1a1a1c;
      --panel: #202023;
      --raised: #26262a;
      --line: #2a2a2e;
      --line-2: #34343a;
      --ink: #ececef;
      --ink-2: #a6a6ad;
      --ink-3: #8c8c96;
      --iris: #6e79f2;
      --iris-bright: #98a0ff;
      --iris-dim: rgba(110, 121, 242, 0.14);
      --iris-line: rgba(110, 121, 242, 0.38);
      --on-accent: #0b0b0c;
      --ok: #3fb984;
      --ok-dim: rgba(63, 185, 132, 0.12);
      --ok-line: rgba(63, 185, 132, 0.36);
      --tool: #f0524d;
      --tool-dim: rgba(240, 82, 77, 0.12);
      --tool-line: rgba(240, 82, 77, 0.4);
    }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--void);
      color: var(--ink);
      font-family: var(--sans);
      font-size: 14px;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .shell { width: 100%; max-width: 460px; }
    .top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
      padding: 0 2px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      color: var(--ink);
      text-decoration: none;
      font-weight: 600;
      font-size: 15px;
      letter-spacing: -0.025em;
    }
    .brand-mark {
      width: 24px;
      height: 24px;
      border-radius: var(--r-ctl);
      background: var(--iris);
      color: var(--on-accent);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
    }
    .spec-badge {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--iris-bright);
      background: var(--iris-dim);
      border: 1px solid var(--iris-line);
      border-radius: var(--r-chip);
      padding: 2px 8px;
      font-variant-numeric: tabular-nums;
    }
    .card {
      width: 100%;
      background: var(--panel);
      border: 1px solid var(--line-2);
      border-radius: var(--r-panel);
      padding: 26px;
    }
    h1 {
      margin: 0 0 6px;
      font-family: var(--display);
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: var(--ink);
    }
    .sub {
      margin: 0 0 18px;
      font-size: 13.5px;
      color: var(--ink-2);
    }
    .sub strong { color: var(--ink); font-weight: 600; }
    .meta {
      background: var(--raised);
      border: 1px solid var(--line);
      border-radius: var(--r-ctl);
      padding: 14px;
      margin-bottom: 18px;
    }
    .redirect-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px 12px;
      padding-bottom: 12px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--line);
    }
    .redirect-label, .scopes-label {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--ink-3);
    }
    .scopes-label { margin-bottom: 8px; }
    .redirect-host {
      display: inline-flex;
      align-items: center;
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 500;
      color: var(--ok);
      background: var(--ok-dim);
      border: 1px solid var(--ok-line);
      border-radius: var(--r-chip);
      padding: 2px 8px;
      word-break: break-all;
    }
    ul.scopes {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .scope-item { display: flex; flex-direction: column; gap: 3px; }
    .scope-pill {
      display: inline-block;
      width: fit-content;
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--ink);
      background: var(--void);
      border: 1px solid var(--line-2);
      border-radius: var(--r-chip);
      padding: 2px 8px;
    }
    .scope-desc { font-size: 12px; color: var(--ink-2); }
    .note {
      font-size: 12.5px;
      color: var(--ink-2);
      margin-bottom: 16px;
    }
    .note code {
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--ink);
      background: var(--raised);
      border: 1px solid var(--line);
      border-radius: var(--r-chip);
      padding: 1px 5px;
    }
    .note strong { color: var(--ink); font-weight: 600; }
    .error {
      background: var(--tool-dim);
      border: 1px solid var(--tool-line);
      border-left: 2px solid var(--tool);
      color: var(--tool);
      border-radius: var(--r-ctl);
      padding: 10px 12px;
      font-size: 12.5px;
      margin-bottom: 16px;
    }
    .btn-primary, button {
      width: 100%;
      display: inline-flex;
      justify-content: center;
      align-items: center;
      height: 38px;
      padding: 0 14px;
      border-radius: var(--r-ctl);
      font-size: 13.5px;
      font-weight: 600;
      letter-spacing: -0.01em;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid var(--iris);
      background: var(--iris);
      color: var(--on-accent);
      transition: background-color 110ms var(--ease), border-color 110ms var(--ease);
    }
    .btn-primary:hover, button:hover {
      background: var(--iris-bright);
      border-color: var(--iris-bright);
    }
    .btn-primary:focus-visible, button:focus-visible, input:focus-visible, a:focus-visible {
      outline: 2px solid var(--iris);
      outline-offset: 2px;
    }
    .divider {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 18px 0;
      font-size: 11px;
      color: var(--ink-3);
      font-family: var(--mono);
    }
    .divider::before, .divider::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--line);
    }
    label {
      display: block;
      font-size: 12px;
      font-weight: 500;
      color: var(--ink-2);
      margin: 12px 0 5px;
    }
    input {
      width: 100%;
      height: 36px;
      padding: 0 11px;
      border-radius: var(--r-ctl);
      border: 1px solid var(--line-2);
      background: var(--void);
      color: var(--ink);
      font-size: 12.5px;
      font-family: var(--mono);
      transition: border-color 110ms var(--ease);
    }
    input::placeholder { color: var(--ink-3); }
    input:focus { border-color: var(--iris); outline: none; }
    button { margin-top: 18px; }
    .footer-note {
      margin: 16px 0 0;
      font-size: 11.5px;
      color: var(--ink-3);
    }
    .footer-note code {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--ink-2);
    }
    .back-row {
      margin-top: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 2px;
      font-size: 12px;
      color: var(--ink-3);
    }
    .back-link {
      color: var(--ink-2);
      text-decoration: none;
    }
    .back-link:hover { color: var(--ink); }
    .trust-tag {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--ink-3);
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; }
    }
  </style>
</head>
<body>
  <div class="shell">
    <header class="top-bar">
      <a class="brand" href="https://devflow.project7.me">
        <span class="brand-mark" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
            <rect x="4" y="4" width="3.5" height="16" fill="currentColor" />
            <path d="M10.5 6H13.5C17.09 6 20 8.686 20 12C20 15.314 17.09 18 13.5 18H10.5" stroke="currentColor" stroke-width="2.8" stroke-linecap="square" />
            <circle cx="13.2" cy="12" r="2.2" fill="var(--on-accent)" />
          </svg>
        </span>
        <span>DevFlow</span>
      </a>
      <span class="spec-badge">OAuth 2.1 · PKCE S256</span>
    </header>
    <main class="card">
      <h1>Connect Jira to DevFlow</h1>
      <p class="sub"><strong>${escapeHtml(params.clientName)}</strong> requests scoped access to your Jira workspace via MCP.</p>
      <div class="meta">
        <div class="redirect-row">
          <span class="redirect-label">Redirecting to</span>
          <strong class="redirect-host" title="Verify this hostname matches the client you trust">${escapeHtml(params.redirectHost)}</strong>
        </div>
        <div class="scopes-label">Requested scopes</div>
        <ul class="scopes">${scopeItems}</ul>
      </div>
      ${errorBanner}
      ${atlassianButton}
      <form method="POST" action="/oauth/authorize/byok">
        <input type="hidden" name="auth_state" value="${escapeHtml(params.stateToken)}" />
        <label for="jira_base_url">Jira Cloud Site URL</label>
        <input id="jira_base_url" name="jira_base_url" type="url" required placeholder="https://your-team.atlassian.net" value="${escapeHtml(params.defaultJiraBaseUrl ?? '')}" />
        <label for="jira_email">Atlassian Account Email</label>
        <input id="jira_email" name="jira_email" type="email" required placeholder="you@company.com" />
        <label for="jira_api_token">Jira API Token</label>
        <input id="jira_api_token" name="jira_api_token" type="password" required autocomplete="off" placeholder="Paste scoped API token" />
        <button type="submit">Verify and Authorize</button>
      </form>
      <p class="footer-note">Access tokens expire quickly and are bound strictly to <code>devflow.project7.me/mcp</code>. Your Jira credentials never appear in tokens, logs, or model context.</p>
    </main>
    <footer class="back-row">
      <a class="back-link" href="https://devflow.project7.me">&larr; Back to devflow.project7.me</a>
      <span class="trust-tag">AES-256-GCM Vault</span>
    </footer>
  </div>
</body>
</html>`;
}
