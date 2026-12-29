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
 * Renders the DevFlow OAuth 2.1 consent screen matching the soft pastel,
 * patterned lime, and brushed shiny silver design system.
 * Zero external scripts, strict HTML escaping, dual Light/Dark themes.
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
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28' fill='none'%3E%3Crect x='0.5' y='0.5' width='27' height='27' rx='7.5' fill='%2353B0AE' stroke='%232D7674' stroke-opacity='0.55'/%3E%3Cg transform='translate(6 6) scale(0.6667)'%3E%3Crect x='4' y='4' width='3.5' height='16' fill='%23102728'/%3E%3Cpath d='M10.5 6H13.5C17.09 6 20 8.686 20 12C20 15.314 17.09 18 13.5 18H10.5' stroke='%23102728' stroke-width='2.8' stroke-linecap='square'/%3E%3Ccircle cx='13.2' cy='12' r='2.2' fill='%23F7CAC9'/%3E%3C/g%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      color-scheme: light;
      --void: #f8f4ee;
      --panel: #fdfaf6;
      --raised: #ece3d7;
      --line: #ded2c4;
      --line-2: #cfc0b0;
      --ink: #221f1c;
      --ink-2: #4a4540;
      --ink-3: #635c56;
      --lime-ink: #102728;
      --lime-line: rgba(45, 118, 116, 0.55);
      --lime-pattern:
        repeating-linear-gradient(-45deg, rgba(16, 39, 40, 0.11) 0px, rgba(16, 39, 40, 0.11) 1.5px, transparent 1.5px, transparent 8px),
        linear-gradient(135deg, #6ec4c2 0%, #53b0ae 58%, #479e9c 100%);
      --silver-ink: #162030;
      --silver-line: rgba(85, 112, 160, 0.45);
      --silver-grad: linear-gradient(125deg, #859dc9 0%, #bdcce6 26%, #92a8d1 48%, #ced9ec 64%, #7f97c4 86%, #adc0e0 100%);
      --ok: #1d6b69;
      --ok-bg: #dff1f0;
      --ok-line: rgba(29, 107, 105, 0.4);
      --tool: #8f3437;
      --tool-bg: #f7cac9;
      --tool-line: rgba(143, 52, 55, 0.4);
      --display: 'Bricolage Grotesque', 'Space Grotesk', system-ui, sans-serif;
      --serif: 'Instrument Serif', Georgia, serif;
      --sans: 'Space Grotesk', -apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', sans-serif;
      --mono: 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Monaco, Consolas, monospace;
      --r-chip: 6px;
      --r-ctl: 9px;
      --r-panel: 14px;
      --ease: cubic-bezier(0.22, 0.61, 0.36, 1);
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme='light']) {
        color-scheme: dark;
        --void: #181c22;
        --panel: #20262e;
        --raised: #272e38;
        --line: #2d3540;
        --line-2: #3b4552;
        --ink: #f3ede4;
        --ink-2: #decdbe;
        --ink-3: #aba197;
        --ok: #78cdcb;
        --ok-bg: rgba(83, 176, 174, 0.16);
        --ok-line: rgba(83, 176, 174, 0.42);
        --tool: #f7cac9;
        --tool-bg: rgba(247, 202, 201, 0.14);
        --tool-line: rgba(247, 202, 201, 0.42);
      }
    }
    :root[data-theme='dark'] {
      color-scheme: dark;
      --void: #181c22;
      --panel: #20262e;
      --raised: #272e38;
      --line: #2d3540;
      --line-2: #3b4552;
      --ink: #f3ede4;
      --ink-2: #decdbe;
      --ink-3: #aba197;
      --ok: #78cdcb;
      --ok-bg: rgba(83, 176, 174, 0.16);
      --ok-line: rgba(83, 176, 174, 0.42);
      --tool: #f7cac9;
      --tool-bg: rgba(247, 202, 201, 0.14);
      --tool-line: rgba(247, 202, 201, 0.42);
    }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(520px 320px at 80% 18%, rgba(83, 176, 174, 0.2), transparent 70%),
        radial-gradient(460px 280px at 18% 82%, rgba(247, 202, 201, 0.28), transparent 70%),
        radial-gradient(420px 240px at 50% 0%, rgba(146, 168, 209, 0.22), transparent 70%),
        var(--void);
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
    .shell { width: 100%; max-width: 470px; }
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
      font-family: var(--display);
      font-weight: 700;
      font-size: 16px;
      letter-spacing: -0.025em;
    }
    .brand-mark {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: var(--lime-pattern);
      border: 1px solid var(--lime-line);
      color: var(--lime-ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
    }
    .spec-badge {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 600;
      color: var(--silver-ink);
      background: var(--silver-grad);
      border: 1px solid var(--silver-line);
      border-radius: 999px;
      padding: 3px 10px;
      font-variant-numeric: tabular-nums;
    }
    .card {
      width: 100%;
      background: var(--panel);
      border: 1px solid var(--silver-line);
      border-radius: var(--r-panel);
      padding: 28px;
      box-shadow: 0 20px 54px -22px rgba(31, 39, 34, 0.22);
    }
    h1 {
      margin: 0 0 6px;
      font-family: var(--display);
      font-size: 25px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: var(--ink);
    }
    h1 em {
      font-family: var(--serif);
      font-style: italic;
      font-weight: 400;
      font-size: 1.1em;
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
      font-weight: 600;
      color: var(--ok);
      background: var(--ok-bg);
      border: 1px solid var(--ok-line);
      border-radius: 999px;
      padding: 2px 10px;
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
      font-weight: 600;
      color: var(--silver-ink);
      background: var(--silver-grad);
      border: 1px solid var(--silver-line);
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
    .error {
      background: var(--tool-bg);
      border: 1px solid var(--tool-line);
      border-left: 3px solid var(--tool);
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
      height: 40px;
      padding: 0 14px;
      border-radius: var(--r-ctl);
      font-size: 13.5px;
      font-weight: 700;
      letter-spacing: -0.01em;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid var(--lime-line);
      background: var(--lime-pattern);
      color: var(--lime-ink);
      box-shadow: inset 0 1px 0 rgba(255, 255, 250, 0.55), 0 8px 18px -10px rgba(83, 176, 174, 0.55);
      transition: transform 140ms var(--ease);
    }
    .btn-primary:hover, button:hover { transform: translateY(-1px); }
    .btn-primary:active, button:active { transform: scale(0.985); }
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
      font-weight: 600;
      color: var(--ink-2);
      margin: 12px 0 5px;
    }
    input {
      width: 100%;
      height: 38px;
      padding: 0 12px;
      border-radius: var(--r-ctl);
      border: 1px solid var(--line-2);
      background: var(--void);
      color: var(--ink);
      font-size: 12.5px;
      font-family: var(--mono);
    }
    input::placeholder { color: var(--ink-3); }
    input:focus { border-color: var(--lime-line); outline: none; box-shadow: 0 0 0 3px rgba(83, 176, 174, 0.28); }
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
    .back-link { color: var(--ink-2); text-decoration: none; }
    .back-link:hover { color: var(--ink); }
    .trust-tag { font-family: var(--mono); font-size: 11px; color: var(--ink-3); }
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
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <rect x="4" y="4" width="3.5" height="16" fill="currentColor" />
            <path d="M10.5 6H13.5C17.09 6 20 8.686 20 12C20 15.314 17.09 18 13.5 18H10.5" stroke="currentColor" stroke-width="2.8" stroke-linecap="square" />
            <circle cx="13.2" cy="12" r="2.2" fill="#F7CAC9" />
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
