import { type KeyboardEvent, useState } from 'react';
import { MCP_ENDPOINT } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';
import { CodeGutter } from './JsonHighlight.js';

type ClientId = 'claude' | 'chatgpt' | 'cursor' | 'vscode' | 'claude-code';
type AuthVariant = 'oauth' | 'legacy';

const CLIENT_TABS: readonly { id: ClientId; label: string }[] = [
  { id: 'claude', label: 'Claude' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'vscode', label: 'VS Code' },
  { id: 'claude-code', label: 'Claude Code' },
];

function getSnippet(client: ClientId, auth: AuthVariant): { title: string; code: string } {
  if (client === 'cursor') {
    if (auth === 'oauth') {
      return {
        title: '.cursor/mcp.json',
        code: JSON.stringify({ mcpServers: { devflow: { url: MCP_ENDPOINT } } }, null, 2),
      };
    }
    return {
      title: '.cursor/mcp.json (Legacy BYOK headers)',
      code: JSON.stringify(
        {
          mcpServers: {
            devflow: {
              url: MCP_ENDPOINT,
              headers: {
                Authorization: 'Bearer <YOUR_MCP_BEARER_TOKEN>',
                'X-Jira-Base-Url': 'https://<your-site>.atlassian.net',
                'X-Jira-Email': '<your-jira-email>',
                'X-Jira-Api-Token': '<your-jira-api-token>',
              },
            },
          },
        },
        null,
        2,
      ),
    };
  }

  if (client === 'vscode') {
    if (auth === 'oauth') {
      return {
        title: '.vscode/mcp.json',
        code: JSON.stringify(
          { servers: { devflow: { type: 'http', url: MCP_ENDPOINT } } },
          null,
          2,
        ),
      };
    }
    return {
      title: '.vscode/mcp.json (Legacy BYOK headers)',
      code: JSON.stringify(
        {
          servers: {
            devflow: {
              type: 'http',
              url: MCP_ENDPOINT,
              headers: {
                Authorization: 'Bearer <YOUR_MCP_BEARER_TOKEN>',
                'X-Jira-Base-Url': 'https://<your-site>.atlassian.net',
                'X-Jira-Email': '<your-jira-email>',
                'X-Jira-Api-Token': '<your-jira-api-token>',
              },
            },
          },
        },
        null,
        2,
      ),
    };
  }

  if (auth === 'oauth') {
    return {
      title: 'Terminal',
      code: `claude mcp add --transport http devflow ${MCP_ENDPOINT}`,
    };
  }
  return {
    title: 'Terminal (Legacy BYOK headers)',
    code: `claude mcp add --transport http devflow ${MCP_ENDPOINT} \\\n  --header "Authorization: Bearer <YOUR_MCP_BEARER_TOKEN>" \\\n  --header "X-Jira-Base-Url: https://<your-site>.atlassian.net" \\\n  --header "X-Jira-Email: <your-jira-email>" \\\n  --header "X-Jira-Api-Token: <your-jira-api-token>"`,
  };
}

export function ConnectWidget() {
  const [client, setClient] = useState<ClientId>('claude');
  const [auth, setAuth] = useState<AuthVariant>('oauth');

  const isHostedConnector = client === 'claude' || client === 'chatgpt';
  const snippet = getSnippet(client, auth);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = CLIENT_TABS[(idx + 1) % CLIENT_TABS.length];
      if (next) {
        setClient(next.id);
      }
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev = CLIENT_TABS[(idx - 1 + CLIENT_TABS.length) % CLIENT_TABS.length];
      if (prev) {
        setClient(prev.id);
      }
    }
  }

  return (
    <section id="connect" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-coord">04 // CONNECT</span>
            <h2 className="section-title">Connect your AI tool via OAuth 2.1</h2>
            <p className="section-desc">
              Automatic RFC 9728 and RFC 8414 discovery with DCR and CIMD support. No manual client
              ID or secret is required for Claude or ChatGPT.
            </p>
          </div>
        </div>

        <div className="plate">
          <div className="tabbar">
            <div className="tabbar-tabs" role="tablist" aria-label="AI client setup">
              {CLIENT_TABS.map((tab, idx) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={client === tab.id}
                  className="ide-tab"
                  onClick={() => setClient(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="connect-body" role="tabpanel" key={`${client}-${auth}`}>
            {isHostedConnector ? (
              <>
                <div className="connect-top">
                  <p className="section-desc" style={{ fontSize: 13.5 }}>
                    {client === 'claude'
                      ? 'Open Settings, open Connectors, and add a custom connector in Claude.'
                      : 'Open Settings, open Apps and Connectors, and add an MCP server in ChatGPT.'}
                  </p>
                  <CopyButton value={MCP_ENDPOINT} label="Copy Server URL" />
                </div>

                <ol className="step-rows">
                  <li>
                    <span className="step-num">01</span>
                    <div>
                      <div className="step-title">Open Connectors</div>
                      <div className="step-desc">
                        {client === 'claude'
                          ? 'Go to Settings, open Connectors, and choose Add custom connector.'
                          : 'Go to Settings, open Apps and Connectors, and create a new MCP connector.'}
                      </div>
                    </div>
                  </li>
                  <li>
                    <span className="step-num">02</span>
                    <div>
                      <div className="step-title">Paste the DevFlow MCP endpoint</div>
                      <div className="step-desc">
                        Enter <code className="mono">{MCP_ENDPOINT}</code> and keep Authentication
                        set to <strong>OAuth</strong>.
                      </div>
                    </div>
                  </li>
                  <li>
                    <span className="step-num">03</span>
                    <div>
                      <div className="step-title">Approve Jira access once</div>
                      <div className="step-desc">
                        Sign in with Atlassian 3LO or paste a scoped Jira API token on the consent
                        screen. Credentials stay encrypted with AES-256-GCM and never reach the
                        model.
                      </div>
                    </div>
                  </li>
                </ol>

                <p className="connect-note">
                  First prompt to run:{' '}
                  <code className="mono">Call connect_jira_check, then reveal_seed on KAN-5.</code>
                </p>
              </>
            ) : (
              <>
                <div className="connect-top">
                  <p className="section-desc" style={{ fontSize: 13.5 }}>
                    Use OAuth 2.1 for browser sign in, or switch to Legacy BYOK headers for headless
                    CLI workflows.
                  </p>
                  <div className="seg" role="tablist" aria-label="Authentication mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={auth === 'oauth'}
                      onClick={() => setAuth('oauth')}
                    >
                      OAuth 2.1
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={auth === 'legacy'}
                      onClick={() => setAuth('legacy')}
                    >
                      Legacy BYOK
                    </button>
                  </div>
                </div>

                <div className="code-wrap">
                  <div className="code-head">
                    <span>{snippet.title}</span>
                    <CopyButton value={snippet.code} label="Copy snippet" />
                  </div>
                  <CodeGutter code={snippet.code} />
                </div>

                <p className="connect-note">
                  Requested scopes: <code className="mono">jira:read</code>,{' '}
                  <code className="mono">memory:write</code>,{' '}
                  <code className="mono">offline_access</code>.
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
