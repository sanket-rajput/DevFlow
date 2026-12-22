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
 * Renders the DevFlow OAuth 2.1 consent screen with exact parity to the public
 * homepage design system (Instrument Sans, IBM Plex Mono, #050505/#0a0a0a/#111111,
 * architectural radii, 3-primitive gate mark, zero prose dashes).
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
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Instrument+Sans:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    :root {
      color-scheme: dark;
      --bg-canvas: #050505;
      --bg-surface: #0a0a0a;
      --bg-elevated: #111111;
      --border-subtle: rgba(255, 255, 255, 0.09);
      --border-strong: rgba(255, 255, 255, 0.18);
      --text-primary: #fafafa;
      --text-secondary: #a1a1aa;
      --text-muted: #71717a;
      --color-accent: #38bdf8;
      --color-accent-dim: rgba(56, 189, 248, 0.1);
      --color-ready: #10b981;
      --font-sans: 'Instrument Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      --font-mono: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
    }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--bg-canvas);
      color: var(--text-primary);
      font-family: var(--font-sans);
      font-size: 14px;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .shell {
      width: 100%;
      max-width: 460px;
    }
    .top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
      padding: 0 2px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      color: var(--text-primary);
      text-decoration: none;
      font-weight: 600;
      font-size: 15px;
      letter-spacing: -0.03em;
    }
    .spec-badge {
      font-family: var(--font-mono);
      font-size: 10.5px;
      color: var(--color-accent);
      background: var(--color-accent-dim);
      border: 1px solid rgba(56, 189, 248, 0.24);
      border-radius: 4px;
      padding: 2px 8px;
      letter-spacing: 0.03em;
      font-variant-numeric: tabular-nums;
    }
    .card {
      width: 100%;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: 8px;
      padding: 28px;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 22px;
      font-weight: 500;
      letter-spacing: -0.03em;
      color: var(--text-primary);
    }
    .sub {
      margin: 0 0 20px;
      font-size: 13.5px;
      color: var(--text-secondary);
      line-height: 1.55;
    }
    .sub strong { color: var(--text-primary); font-weight: 500; }
    .meta {
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 6px;
      padding: 14px;
      margin-bottom: 18px;
    }
    .redirect-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 12px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--border-subtle);
    }
    .redirect-label {
      font-family: var(--font-mono);
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-muted);
    }
    .redirect-host {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 500;
      color: var(--color-ready);
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.28);
      border-radius: 4px;
      padding: 2px 8px;
      word-break: break-all;
    }
    .scopes-label {
      font-family: var(--font-mono);
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-muted);
      margin-bottom: 8px;
    }
    ul.scopes {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .scope-item {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .scope-pill {
      display: inline-block;
      width: fit-content;
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--text-primary);
      background: var(--bg-canvas);
      border: 1px solid var(--border-strong);
      border-radius: 4px;
      padding: 2px 8px;
    }
    .scope-desc {
      font-size: 12px;
      color: var(--text-secondary);
      padding-left: 1px;
    }
    .note {
      font-size: 12.5px;
      color: var(--text-secondary);
      margin-bottom: 16px;
      line-height: 1.55;
    }
    .note code {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--text-primary);
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 4px;
      padding: 1px 5px;
    }
    .note strong { color: var(--text-primary); font-weight: 500; }
    .error {
      background: rgba(244, 63, 94, 0.1);
      border: 1px solid rgba(244, 63, 94, 0.35);
      color: #fecdd3;
      border-radius: 6px;
      padding: 10px 12px;
      font-size: 12px;
      margin-bottom: 16px;
    }
    .btn-primary, button {
      width: 100%;
      display: inline-flex;
      justify-content: center;
      align-items: center;
      padding: 10px 14px;
      border-radius: 6px;
      font-size: 13.5px;
      font-weight: 500;
      letter-spacing: -0.01em;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid var(--text-primary);
      background: var(--text-primary);
      color: var(--bg-canvas);
      transition: opacity 150ms var(--ease-out);
    }
    .btn-primary:hover, button:hover { opacity: 0.9; }
    .btn-primary:focus-visible, button:focus-visible, input:focus-visible, a:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    .divider {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 18px 0;
      font-size: 10px;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-family: var(--font-mono);
    }
    .divider::before, .divider::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--border-subtle);
    }
    label {
      display: block;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary);
      margin: 12px 0 5px;
    }
    input {
      width: 100%;
      padding: 9px 11px;
      border-radius: 6px;
      border: 1px solid var(--border-subtle);
      background: var(--bg-canvas);
      color: var(--text-primary);
      font-size: 12.5px;
      font-family: var(--font-mono);
      transition: border-color 150ms var(--ease-out);
    }
    input::placeholder { color: var(--text-muted); }
    input:hover { border-color: var(--border-strong); }
    input:focus { border-color: var(--color-accent); outline: none; }
    button { margin-top: 18px; }
    .footer-note {
      margin: 16px 0 0;
      font-size: 11.5px;
      color: var(--text-muted);
      line-height: 1.5;
    }
    .footer-note code {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--text-secondary);
    }
    .back-row {
      margin-top: 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 2px;
      font-size: 12px;
      color: var(--text-muted);
    }
    .back-link {
      color: var(--text-secondary);
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: color 150ms var(--ease-out);
    }
    .back-link:hover { color: var(--text-primary); }
    .trust-tag {
      font-family: var(--font-mono);
      font-size: 10.5px;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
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
        <svg width="20" height="20" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="4" y="5" width="4" height="22" fill="#fafafa" />
          <path d="M12 7H17C22.523 7 27 11.029 27 16C27 20.971 22.523 25 17 25H12" stroke="#fafafa" stroke-width="3.5" stroke-linecap="square" />
          <circle cx="16.25" cy="16" r="3" fill="#38bdf8" />
        </svg>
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
