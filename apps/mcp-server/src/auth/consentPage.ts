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

/**
 * Renders a minimal dark-mode DevFlow Connect & Consent screen (#0a0a0a telemetry aesthetic).
 * All dynamic values are strictly HTML-escaped to prevent XSS.
 */
export function renderConsentPage(params: ConsentPageParams): string {
  const scopeItems = params.scopes
    .map((scope) => `<li><code>${escapeHtml(scope)}</code></li>`)
    .join('');

  const errorBanner = params.errorMessage
    ? `<div class="error" role="alert">${escapeHtml(params.errorMessage)}</div>`
    : '';

  const atlassianButton = params.atlassianAuthUrl
    ? `<a class="btn-primary" href="${escapeHtml(params.atlassianAuthUrl)}">Continue with Atlassian Jira (OAuth 2.0)</a>
       <div class="divider"><span>or connect with a Jira API token (BYOK)</span></div>`
    : `<div class="note">Enter your Jira Cloud credentials below. They are verified live and stored encrypted with AES-256-GCM — never exposed to the AI client.</div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Connect Jira — DevFlow MCP</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #0a0a0a;
      color: #f4f4f5;
      font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: #111113;
      border: 1px solid #27272a;
      border-radius: 12px;
      padding: 28px;
    }
    h1 { margin: 0 0 6px; font-size: 20px; font-weight: 600; letter-spacing: -0.02em; }
    .sub { margin: 0 0 20px; font-size: 13px; color: #a1a1aa; line-height: 1.5; }
    .meta {
      background: #09090b;
      border: 1px solid #27272a;
      border-radius: 8px;
      padding: 12px 14px;
      margin-bottom: 18px;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #d4d4d8;
    }
    .meta strong { color: #fafafa; }
    ul.scopes { margin: 8px 0 0; padding-left: 18px; }
    ul.scopes li { margin: 3px 0; }
    .note { font-size: 12px; color: #a1a1aa; margin-bottom: 14px; line-height: 1.45; }
    .error {
      background: #2b1114;
      border: 1px solid #7f1d1d;
      color: #fecaca;
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 12px;
      margin-bottom: 14px;
    }
    .btn-primary, button {
      width: 100%;
      display: inline-flex;
      justify-content: center;
      align-items: center;
      padding: 10px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid #3f3f46;
      background: #f4f4f5;
      color: #09090b;
    }
    .btn-primary:hover, button:hover { background: #e4e4e7; }
    .divider {
      text-align: center;
      margin: 18px 0;
      font-size: 11px;
      color: #71717a;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    label { display: block; font-size: 12px; color: #d4d4d8; margin: 12px 0 5px; }
    input {
      width: 100%;
      padding: 9px 11px;
      border-radius: 7px;
      border: 1px solid #27272a;
      background: #09090b;
      color: #f4f4f5;
      font-size: 13px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    input:focus { outline: 2px solid #52525b; border-color: #71717a; }
    button { margin-top: 16px; }
    .footer { margin-top: 16px; font-size: 11px; color: #71717a; line-height: 1.4; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Connect Jira to DevFlow</h1>
    <p class="sub"><strong>${escapeHtml(params.clientName)}</strong> requests access to your Jira workspace via MCP.</p>
    <div class="meta">
      <div>Redirect host: <strong>${escapeHtml(params.redirectHost)}</strong></div>
      <div>Scopes:</div>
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
      <button type="submit">Verify &amp; Authorize</button>
    </form>
    <p class="footer">Short-lived JWT tokens are scoped strictly to DevFlow MCP. Your Jira credentials are never embedded in tokens, logs, or LLM context.</p>
  </main>
</body>
</html>`;
}
