import { useState } from 'react';
import { SANDBOX_TICKETS, type SandboxTicket } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';
import { JsonHighlight } from './JsonHighlight.js';

type OutputView = 'gate' | 'json';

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

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function asBlockerKeys(value: unknown): { key: string; status: string }[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: { key: string; status: string }[] = [];
  for (const item of value) {
    if (item && typeof item === 'object') {
      const record = item as { target_key?: unknown; target_status?: unknown };
      if (typeof record.target_key === 'string') {
        out.push({
          key: record.target_key,
          status: typeof record.target_status === 'string' ? record.target_status : 'Open',
        });
      }
    }
  }
  return out;
}

export function ReadinessSandbox() {
  const [selectedKey, setSelectedKey] = useState<SandboxTicket['key']>('KAN-5');
  const [view, setView] = useState<OutputView>('gate');

  const firstTicket = SANDBOX_TICKETS[0];
  if (!firstTicket) {
    return null;
  }
  const ticket = SANDBOX_TICKETS.find((t) => t.key === selectedKey) ?? firstTicket;

  const acceptanceCriteria = asStringArray(ticket.contractJson['acceptance_criteria']);
  const constraints = asStringArray(ticket.contractJson['constraints']);
  const reasons = asStringArray(ticket.readinessJson['reasons']);
  const checklist = asStringArray(ticket.readinessJson['clarification_checklist']);
  const openBlockers = asBlockerKeys(ticket.readinessJson['open_blockers']);
  const missingFields = asStringArray(ticket.contractJson['missing_fields']);
  const gateAction =
    typeof ticket.readinessJson['gate_action'] === 'string'
      ? ticket.readinessJson['gate_action']
      : 'ALLOW_CODING';

  const copyPayload = view === 'json' ? ticket.contractJson : ticket.readinessJson;

  return (
    <section id="demo" className="section">
      <div className="container">
        <div className="section-header">
          <span className="section-kicker">01 / Readiness Gate</span>
          <div className="section-heading-group">
            <h2 className="section-title">Inspect Jira tickets before code is written</h2>
            <p className="section-desc">
              No sign in required. Switch between a ready ticket, a blocked dependency, and an
              ambiguous spec to see what DevFlow sends to your coding agent.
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
                  aria-selected={view === 'gate'}
                  className="seg-btn"
                  onClick={() => setView('gate')}
                >
                  Gate View
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'json'}
                  className="seg-btn"
                  onClick={() => setView('json')}
                >
                  Raw JSON
                </button>
              </div>
              <CopyButton value={JSON.stringify(copyPayload, null, 2)} label="Copy JSON" />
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

            <div className="sandbox-pane" role="tabpanel">
              <div className="pane-label">
                <span>
                  {view === 'gate'
                    ? 'verify_ticket_readiness · Gate Card'
                    : 'reveal_seed · Contract JSON'}
                </span>
                <span>{view === 'gate' ? gateAction : 'JSON output'}</span>
              </div>

              {view === 'json' ? (
                <JsonHighlight data={ticket.contractJson} />
              ) : (
                <div className="gate-card">
                  <div className="gate-banner">
                    <span className={`status-pill ${pillClass(ticket.readiness)}`}>
                      {ticket.readiness}
                    </span>
                    <span className="gate-reason">{reasons[0] ?? 'Evaluated by DevFlow.'}</span>
                  </div>

                  {openBlockers.length > 0 ? (
                    <div className="gate-section">
                      <div className="gate-section-label">Open blockers</div>
                      <ul className="gate-list">
                        {openBlockers.map((blocker) => (
                          <li key={blocker.key} className="gate-list-item">
                            <span className="gate-marker blocked" aria-hidden="true">
                              !
                            </span>
                            <span>
                              <code className="mono">{blocker.key}</code> ({blocker.status})
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {acceptanceCriteria.length > 0 ? (
                    <div className="gate-section">
                      <div className="gate-section-label">Acceptance criteria</div>
                      <ul className="gate-list">
                        {acceptanceCriteria.map((item) => (
                          <li key={item} className="gate-list-item">
                            <span className="gate-marker ready" aria-hidden="true">
                              &#10003;
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {constraints.length > 0 ? (
                    <div className="gate-section">
                      <div className="gate-section-label">Constraints</div>
                      <ul className="gate-list">
                        {constraints.map((item) => (
                          <li key={item} className="gate-list-item">
                            <span className="gate-marker neutral" aria-hidden="true">
                              &middot;
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {missingFields.length > 0 ? (
                    <div className="gate-section">
                      <div className="gate-section-label">Missing fields</div>
                      <div className="gate-tag-row">
                        {missingFields.map((field) => (
                          <span key={field} className="status-pill ambiguous">
                            {field}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {checklist.length > 0 ? (
                    <div className="gate-section">
                      <div className="gate-section-label">Required before coding</div>
                      <ul className="gate-list">
                        {checklist.map((item) => (
                          <li key={item} className="gate-list-item">
                            <span className="gate-marker ambiguous" aria-hidden="true">
                              &rarr;
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="gate-footer">
                    <span className="citation-chip">{ticket.citation}</span>
                    <span className="gate-action-label mono">{gateAction}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
