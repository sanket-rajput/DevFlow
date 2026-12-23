import { type KeyboardEvent, useState } from 'react';
import { SANDBOX_TICKETS } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';
import { JsonHighlight } from './JsonHighlight.js';

type InspectorTab = 'gate' | 'json';

export function ReadinessSandbox() {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [view, setView] = useState<InspectorTab>('gate');

  const ticket = SANDBOX_TICKETS[selectedIndex] ?? SANDBOX_TICKETS[0];
  if (!ticket) {
    return null;
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSelectedIndex((idx + 1) % SANDBOX_TICKETS.length);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSelectedIndex((idx - 1 + SANDBOX_TICKETS.length) % SANDBOX_TICKETS.length);
    }
  }

  const chipClass =
    ticket.readiness === 'READY'
      ? 'chip chip-ok'
      : ticket.readiness === 'BLOCKED'
        ? 'chip chip-tool'
        : 'chip chip-quality';

  const bannerClass =
    ticket.readiness === 'READY'
      ? 'banner b-ok'
      : ticket.readiness === 'BLOCKED'
        ? 'banner b-tool'
        : 'banner b-quality';

  const activeJson = view === 'json' ? ticket.contractJson : ticket.readinessJson;
  const serializedJson = JSON.stringify(activeJson, null, 2);

  const acceptanceCriteria = Array.isArray(ticket.contractJson.acceptance_criteria)
    ? ticket.contractJson.acceptance_criteria.filter((v): v is string => typeof v === 'string')
    : [];
  const constraints = Array.isArray(ticket.contractJson.constraints)
    ? ticket.contractJson.constraints.filter((v): v is string => typeof v === 'string')
    : [];
  const missingFields = Array.isArray(ticket.contractJson.missing_fields)
    ? ticket.contractJson.missing_fields.filter((v): v is string => typeof v === 'string')
    : [];
  const reasons = Array.isArray(ticket.readinessJson.reasons)
    ? ticket.readinessJson.reasons.filter((v): v is string => typeof v === 'string')
    : [];
  const checklist = Array.isArray(ticket.readinessJson.clarification_checklist)
    ? ticket.readinessJson.clarification_checklist.filter((v): v is string => typeof v === 'string')
    : [];

  return (
    <section id="demo" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-coord">02 // INSPECT</span>
            <h2 className="section-title">Inspect what your agent actually receives</h2>
            <p className="section-desc">
              Switch between three real shapes from project KAN to compare the sanitized Jira input
              against the structured readiness gate verdict and raw contract JSON.
            </p>
          </div>
          <span className="sample-note">Sample data from Jira KAN</span>
        </div>

        <div className="plate">
          <div className="tabbar">
            <div className="tabbar-tabs" role="tablist" aria-label="Ticket selector">
              {SANDBOX_TICKETS.map((item, idx) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={idx === selectedIndex}
                  className="ide-tab"
                  onClick={() => setSelectedIndex(idx)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  <span>{item.key}</span>
                  <span
                    className={`stat ${
                      item.readiness === 'READY'
                        ? 'ok'
                        : item.readiness === 'BLOCKED'
                          ? 'bad'
                          : 'warn'
                    }`}
                  >
                    <i aria-hidden="true" />
                    <span>{item.readiness}</span>
                  </span>
                </button>
              ))}
            </div>

            <div className="tabbar-actions">
              <div className="seg" role="tablist" aria-label="Inspector output format">
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'gate'}
                  onClick={() => setView('gate')}
                >
                  Gate View
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'json'}
                  onClick={() => setView('json')}
                >
                  Raw JSON
                </button>
              </div>
              <CopyButton value={serializedJson} label="Copy JSON" />
            </div>
          </div>

          <div className="inspector-split" role="tabpanel" key={`${ticket.key}-${view}`}>
            <div className="inspector-pane">
              <div className="pane-head">
                <span className="mono">Jira input</span>
                <span className="mono">{ticket.jiraStatus}</span>
              </div>

              <h3 className="ticket-title">{ticket.summary}</h3>

              <div className="kv-list">
                <div className="kv-row">
                  <span className="kv-k">Issue key</span>
                  <span className="kv-v">{ticket.key}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Parent epic</span>
                  <span className="kv-v">{ticket.epicKey ?? 'None'}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Links</span>
                  <span className="kv-v">{ticket.linksLabel}</span>
                </div>
              </div>

              <div className="untrusted-box">
                <span className="untrusted-label">&lt;untrusted_jira_text&gt;</span>
                <p className="untrusted-text">{ticket.rawText}</p>
              </div>

              <span className="citation-chip">{ticket.citation}</span>
            </div>

            <div className="inspector-pane">
              <div className="pane-head">
                <span className="mono">
                  {view === 'gate' ? 'Readiness gate verdict' : 'Contract payload'}
                </span>
                <span className={chipClass}>
                  <span className="dot" aria-hidden="true" />
                  <span>{ticket.gateAction}</span>
                </span>
              </div>

              {view === 'gate' ? (
                <>
                  <div className={bannerClass}>
                    <div>
                      <h4 className="banner-title">
                        {ticket.key}: {ticket.readiness}
                      </h4>
                      <p className="banner-desc">{reasons.join(' ')}</p>
                    </div>
                  </div>

                  {ticket.culpritChain ? (
                    <div className="gate-group">
                      <h5 className="gate-group-title">Dependency chain</h5>
                      <div className="rc-chain" aria-label="Blocker chain">
                        {ticket.culpritChain.map((node, idx) => (
                          <span key={`${node}-${idx}`} style={{ display: 'inline-flex', gap: 8 }}>
                            {idx > 0 ? (
                              <span className="rc-arrow" aria-hidden="true">
                                {'->'}
                              </span>
                            ) : null}
                            <span
                              className={`rc-node${
                                idx === ticket.culpritChain!.length - 1 ? ' culprit' : ''
                              }`}
                            >
                              {node}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="gate-group">
                    <h5 className="gate-group-title">Acceptance criteria</h5>
                    {acceptanceCriteria.length === 0 ? (
                      <p className="banner-desc">No testable acceptance criteria extracted.</p>
                    ) : (
                      <ul className="gate-list">
                        {acceptanceCriteria.map((item) => (
                          <li key={item}>
                            <span className="gate-m-ok" aria-hidden="true">
                              +
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {constraints.length > 0 ? (
                    <div className="gate-group">
                      <h5 className="gate-group-title">Constraints</h5>
                      <ul className="gate-list">
                        {constraints.map((item) => (
                          <li key={item}>
                            <span className="gate-m-accent" aria-hidden="true">
                              *
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {missingFields.length > 0 ? (
                    <div className="gate-group">
                      <h5 className="gate-group-title">Missing fields</h5>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {missingFields.map((field) => (
                          <span key={field} className="chip chip-quality mono">
                            {field}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {checklist.length > 0 ? (
                    <div className="gate-group">
                      <h5 className="gate-group-title">Required next action</h5>
                      <ul className="gate-list">
                        {checklist.map((item) => (
                          <li key={item}>
                            <span
                              className={
                                ticket.readiness === 'BLOCKED' ? 'gate-m-bad' : 'gate-m-warn'
                              }
                              aria-hidden="true"
                            >
                              !
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              ) : (
                <JsonHighlight data={activeJson} />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
