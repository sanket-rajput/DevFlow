import { useState } from 'react';
import { SANDBOX_TICKETS, type SandboxTicket } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';
import { JsonHighlight } from './JsonHighlight.js';

type OutputView = 'contract' | 'readiness';

function pillClass(readiness: SandboxTicket['readiness']): string {
  switch (readiness) {
    case 'READY':
      return 'ready';
    case 'BLOCKED':
      return 'blocked';
    case 'AMBIGUOUS':
      return 'ambiguous';
  }
}

export function ReadinessSandbox() {
  const [selectedKey, setSelectedKey] = useState<SandboxTicket['key']>('KAN-5');
  const [view, setView] = useState<OutputView>('contract');

  const firstTicket = SANDBOX_TICKETS[0];
  if (!firstTicket) {
    return null;
  }
  const ticket = SANDBOX_TICKETS.find((t) => t.key === selectedKey) ?? firstTicket;
  const activeJson = view === 'contract' ? ticket.contractJson : ticket.readinessJson;

  return (
    <section id="demo" className="section">
      <div className="container">
        <div className="section-header">
          <span className="section-kicker">01 / Readiness Gate</span>
          <div className="section-heading-group">
            <h2 className="section-title">Inspect Jira tickets before code is written</h2>
            <p className="section-desc">
              No sign in required. Switch between a ready ticket, a blocked dependency, and an
              ambiguous spec to see the contract DevFlow returns to your agent.
            </p>
          </div>
        </div>

        <div className="sandbox-frame">
          <div className="sandbox-toolbar">
            <div className="tab-group" role="tablist" aria-label="Sample Jira tickets">
              {SANDBOX_TICKETS.map((item) => {
                const isSelected = item.key === ticket.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className="ticket-tab"
                    onClick={() => setSelectedKey(item.key)}
                  >
                    <span>{item.key}</span>
                    <span className={`status-pill ${pillClass(item.readiness)}`}>
                      {item.readiness}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="sandbox-controls">
              <div className="segmented" role="tablist" aria-label="Output view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'contract'}
                  className="seg-btn"
                  onClick={() => setView('contract')}
                >
                  Contract
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'readiness'}
                  className="seg-btn"
                  onClick={() => setView('readiness')}
                >
                  Readiness Gate
                </button>
              </div>
              <CopyButton value={JSON.stringify(activeJson, null, 2)} label="Copy JSON" />
            </div>
          </div>

          <div className="sandbox-split">
            <div className="sandbox-pane">
              <div className="pane-label">
                <span>Raw Jira Ticket</span>
                <span className={`status-pill ${pillClass(ticket.readiness)}`}>
                  {ticket.readiness}
                </span>
              </div>

              <h3 className="raw-ticket-title">
                {ticket.key}: {ticket.summary}
              </h3>

              <div className="raw-meta-row">
                <span className="meta-chip">Status: {ticket.jiraStatus}</span>
                <span className="meta-chip">{ticket.linksLabel}</span>
              </div>

              <div className="untrusted-box">
                <span className="untrusted-tag">
                  &lt;untrusted_jira_text&gt; sanitized before reaching LLM
                </span>
                <p className="untrusted-text">{ticket.rawText}</p>
              </div>

              <span className="citation-chip">{ticket.citation}</span>
            </div>

            <div className="sandbox-pane">
              <div className="pane-label">
                <span>
                  {view === 'contract'
                    ? 'reveal_seed · MCP Contract'
                    : 'verify_ticket_readiness · Gate Output'}
                </span>
                <span>JSON output</span>
              </div>
              <JsonHighlight data={activeJson} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
