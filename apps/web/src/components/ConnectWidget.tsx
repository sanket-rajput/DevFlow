import { useState } from 'react';
import { MCP_ENDPOINT, MCP_TOOL_INDEX } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';
import { CodeGutter } from './JsonHighlight.js';

type CliTarget = 'claude-code' | 'cursor' | 'opencode' | 'vscode' | 'curl' | 'claude' | 'chatgpt';
type AuthVariant = 'oauth' | 'legacy';

const CLI_TARGETS: readonly { id: CliTarget; label: string }[] = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 'vscode', label: 'VS Code' },
  { id: 'curl', label: 'cURL' },
  { id: 'claude', label: 'Claude App' },
  { id: 'chatgpt', label: 'ChatGPT' },
];

function getSnippet(target: CliTarget, auth: AuthVariant): { title: string; code: string } {
  if (target === 'claude' || target === 'chatgpt') {
    return {
      title: target === 'claude' ? 'Settings -> Connectors -> OAuth' : 'Settings -> Apps -> MCP',
      code: MCP_ENDPOINT,
    };
  }
  if (target === 'cursor') {
    return {
      title: '.cursor/mcp.json',
      code: JSON.stringify(
        auth === 'oauth'
          ? { mcpServers: { devflow: { url: MCP_ENDPOINT } } }
          : {
              mcpServers: {
                devflow: {
                  url: MCP_ENDPOINT,
                  headers: {
                    Authorization: 'Bearer <MCP_TOKEN>',
                    'X-Jira-Base-Url': 'https://<site>.atlassian.net',
                    'X-Jira-Email': '<email>',
                    'X-Jira-Api-Token': '<token>',
                  },
                },
              },
            },
        null,
        2,
      ),
    };
  }
  if (target === 'opencode') {
    return {
      title: 'opencode.json',
      code: JSON.stringify(
        {
          mcp: {
            devflow:
              auth === 'oauth'
                ? { type: 'remote', url: MCP_ENDPOINT, enabled: true }
                : {
                    type: 'remote',
                    url: MCP_ENDPOINT,
                    enabled: true,
                    headers: {
                      Authorization: 'Bearer <MCP_TOKEN>',
                      'X-Jira-Base-Url': 'https://<site>.atlassian.net',
                      'X-Jira-Email': '<email>',
                      'X-Jira-Api-Token': '<token>',
                    },
                  },
          },
        },
        null,
        2,
      ),
    };
  }
  if (target === 'vscode') {
    return {
      title: '.vscode/mcp.json',
      code: JSON.stringify(
        {
          servers: {
            devflow:
              auth === 'oauth'
                ? { type: 'http', url: MCP_ENDPOINT }
                : {
                    type: 'http',
                    url: MCP_ENDPOINT,
                    headers: {
                      Authorization: 'Bearer <MCP_TOKEN>',
                      'X-Jira-Base-Url': 'https://<site>.atlassian.net',
                      'X-Jira-Email': '<email>',
                      'X-Jira-Api-Token': '<token>',
                    },
                  },
          },
        },
        null,
        2,
      ),
    };
  }
  if (target === 'curl') {
    return {
      title: 'Terminal',
      code:
        auth === 'oauth'
          ? `curl -fsS https://devflow.project7.me/.well-known/oauth-protected-resource/mcp`
          : `curl -i -X POST ${MCP_ENDPOINT} -H "Authorization: Bearer <MCP_TOKEN>" -H "X-Jira-Api-Token: <token>" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`,
    };
  }
  return {
    title: 'Terminal',
    code:
      auth === 'oauth'
        ? `claude mcp add --transport http devflow ${MCP_ENDPOINT}`
        : `claude mcp add --transport http devflow ${MCP_ENDPOINT} --header "Authorization: Bearer <MCP_TOKEN>"`,
  };
}

export function ConnectWidget() {
  const [target, setTarget] = useState<CliTarget>('claude-code');
  const [auth, setAuth] = useState<AuthVariant>('oauth');
  const [toolQuery, setToolQuery] = useState('');

  const snippet = getSnippet(target, auth);
  const normalized = toolQuery.trim().toLowerCase();
  const visibleTools = MCP_TOOL_INDEX.filter(
    (tool) =>
      !normalized ||
      tool.name.toLowerCase().includes(normalized) ||
      tool.gate.toLowerCase().includes(normalized),
  );

  return (
    <section id="connect" className="section">
      <div className="container">
        <div className="section-head-slim">
          <h2 className="section-title-slim">
            Connect in <em>15 seconds.</em>
          </h2>
          <div className="connect-toolbar">
            <select
              className="warp-select mono"
              aria-label="Choose AI client"
              value={target}
              onChange={(event) => setTarget(event.target.value as CliTarget)}
            >
              {CLI_TARGETS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            {target !== 'claude' && target !== 'chatgpt' ? (
              <div className="seg" role="tablist" aria-label="Auth mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={auth === 'oauth'}
                  onClick={() => setAuth('oauth')}
                >
                  OAuth
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={auth === 'legacy'}
                  onClick={() => setAuth('legacy')}
                >
                  BYOK
                </button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="code-wrap plate-3d">
          <div className="code-head">
            <span>{snippet.title}</span>
            <CopyButton value={snippet.code} label="Copy" />
          </div>
          <CodeGutter code={snippet.code} />
        </div>

        {/* Mintlify compact searchable tool strip */}
        <div className="tool-strip">
          <input
            type="search"
            className="tool-search mono"
            value={toolQuery}
            onChange={(event) => setToolQuery(event.target.value)}
            placeholder="Filter 7 MCP tools..."
            aria-label="Filter MCP tools"
          />
          <div className="tool-pills">
            {visibleTools.map((tool) => (
              <span key={tool.name} className="tool-pill-card mono" title={tool.role}>
                <strong>{tool.name}</strong>
                <span>{tool.gate}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
