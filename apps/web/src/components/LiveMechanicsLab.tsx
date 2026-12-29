import { useEffect, useState } from 'react';
import {
  type AclFilter,
  DIFF_REWRITE_LINES,
  RAG_CHUNKS,
  SANDBOX_TICKETS,
  type SandboxTicket,
} from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';
import { JsonHighlight } from './JsonHighlight.js';

interface LiveMechanicsLabProps {
  selectedTicketKey: SandboxTicket['key'];
  onSelectTicketKey: (key: SandboxTicket['key']) => void;
}

type LabMode = 'contract' | 'rag';
type OutputFormat = 'gate' | 'json';

export function LiveMechanicsLab({ selectedTicketKey, onSelectTicketKey }: LiveMechanicsLabProps) {
  const [mode, setMode] = useState<LabMode>('contract');
  const [format, setFormat] = useState<OutputFormat>('gate');
  const [minScore, setMinScore] = useState(0.55);
  const [aclFilter, setAclFilter] = useState<AclFilter>('backend');
  const [diffStep, setDiffStep] = useState(DIFF_REWRITE_LINES.length);

  const selectedIndex = Math.max(
    0,
    SANDBOX_TICKETS.findIndex((item) => item.key === selectedTicketKey),
  );
  const ticket = SANDBOX_TICKETS[selectedIndex] ?? SANDBOX_TICKETS[0];

  useEffect(() => {
    if (mode !== 'contract') {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setDiffStep(DIFF_REWRITE_LINES.length);
      return;
    }
    const timer = window.setInterval(() => {
      setDiffStep((prev) => (prev >= DIFF_REWRITE_LINES.length ? 1 : prev + 1));
    }, 1050);
    return () => window.clearInterval(timer);
  }, [mode]);

  if (!ticket) {
    return null;
  }

  const activeJson = format === 'json' ? ticket.contractJson : ticket.readinessJson;
  const serializedJson = JSON.stringify(activeJson, null, 2);

  const acceptanceCriteria = Array.isArray(ticket.contractJson.acceptance_criteria)
    ? ticket.contractJson.acceptance_criteria.filter((v): v is string => typeof v === 'string')
    : [];
  const missingFields = Array.isArray(ticket.contractJson.missing_fields)
    ? ticket.contractJson.missing_fields.filter((v): v is string => typeof v === 'string')
    : [];

  const chipClass =
    ticket.readiness === 'READY'
      ? 'chip chip-ok'
      : ticket.readiness === 'BLOCKED'
        ? 'chip chip-tool'
        : 'chip chip-quality';

  const aclScopedChunks = RAG_CHUNKS.filter((row) =>
    aclFilter === 'all' ? true : row.aclGroup === aclFilter,
  );
  const matchingChunks = aclScopedChunks.filter((row) => row.score >= minScore);
  const ragGrounded = matchingChunks.length > 0;
  const compactDiff = [DIFF_REWRITE_LINES[0], DIFF_REWRITE_LINES[3], DIFF_REWRITE_LINES[4]].filter(
    (item) => Boolean(item),
  );

  return (
    <section id="demo" className="section">
      <div className="container">
        <div className="section-head-slim">
          <h2 className="section-title-slim">
            Try the <em>gate</em> live.
          </h2>
          <div className="morph-seg" role="tablist" aria-label="Lab mode">
            <span
              className="morph-thumb"
              style={{ transform: `translateX(${mode === 'contract' ? '0%' : '100%'})` }}
              aria-hidden="true"
            />
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'contract'}
              onClick={() => setMode('contract')}
            >
              Contract
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'rag'}
              onClick={() => setMode('rag')}
            >
              RAG Slider
            </button>
          </div>
        </div>

        <article className="plate plate-3d">
          {mode === 'contract' ? (
            <>
              <div className="tabbar">
                <div className="tabbar-tabs" role="tablist" aria-label="Tickets">
                  {SANDBOX_TICKETS.map((item, idx) => (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      aria-selected={idx === selectedIndex}
                      className="ide-tab"
                      onClick={() => onSelectTicketKey(item.key)}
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
                      </span>
                    </button>
                  ))}
                </div>

                <div className="tabbar-actions">
                  <div className="seg" role="tablist" aria-label="Format">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={format === 'gate'}
                      onClick={() => setFormat('gate')}
                    >
                      Visual
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={format === 'json'}
                      onClick={() => setFormat('json')}
                    >
                      JSON
                    </button>
                  </div>
                  <CopyButton value={serializedJson} label="Copy" />
                </div>
              </div>

              <div className="inspector-split" role="tabpanel" key={`${ticket.key}-${format}`}>
                <div className="inspector-pane">
                  <div className="pane-head">
                    <span className="mono">Jira Input</span>
                    <span className="mono">{ticket.key}</span>
                  </div>
                  <h3 className="ticket-title">{ticket.summary}</h3>
                  <div className="untrusted-box" style={{ marginTop: 14 }}>
                    <span className="untrusted-label">&lt;untrusted_jira_text&gt;</span>
                    <p className="untrusted-text">{ticket.rawText}</p>
                  </div>
                </div>

                <div className="inspector-pane">
                  <div className="pane-head">
                    <span className="mono">Contract Output</span>
                    <span className={chipClass}>
                      <span className="dot" aria-hidden="true" />
                      <span>{ticket.gateAction}</span>
                    </span>
                  </div>

                  {format === 'gate' ? (
                    <div className="clean-verdict-stack">
                      {ticket.culpritChain ? (
                        <div className="rc-chain" aria-label="Blocker chain">
                          {ticket.culpritChain.map((node, idx) => (
                            <span
                              key={`${node}-${idx}`}
                              style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}
                            >
                              {idx > 0 ? <span className="rc-arrow">{'->'}</span> : null}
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
                      ) : null}

                      {acceptanceCriteria.length > 0 ? (
                        <ul className="gate-list">
                          {acceptanceCriteria.map((item) => (
                            <li key={item}>
                              <span className="gate-m-ok">+</span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {missingFields.map((field) => (
                            <span key={field} className="chip chip-quality mono">
                              missing: {field}
                            </span>
                          ))}
                        </div>
                      )}

                      <span className="citation-chip">{ticket.citation}</span>
                    </div>
                  ) : (
                    <JsonHighlight data={activeJson} />
                  )}
                </div>
              </div>

              <div className="diff-strip-slim">
                <div className="diff-body mono" aria-label="Injection sanitization diff">
                  {compactDiff.map((line, idx) => {
                    if (!line) {
                      return null;
                    }
                    const shown = idx * 2 < diffStep;
                    return (
                      <div
                        key={`${line.tag}-${idx}`}
                        className={`diff-line diff-${line.kind}${shown ? ' is-shown' : ''}`}
                      >
                        <span className="diff-sign">{line.kind === 'removed' ? '-' : '+'}</span>
                        <span className="diff-tag">{line.tag}</span>
                        <span className="diff-text">{line.text}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="rag-lab" role="tabpanel">
              <div className="rag-controls-slim">
                <div className="rag-slider-card">
                  <div className="rag-slider-head">
                    <label htmlFor="min-score-slider" className="mono">
                      min_score
                    </label>
                    <span className="chip chip-lime mono tnum">{minScore.toFixed(2)}</span>
                  </div>
                  <input
                    id="min-score-slider"
                    type="range"
                    min={0.3}
                    max={0.85}
                    step={0.01}
                    value={minScore}
                    onChange={(event) => setMinScore(Number(event.target.value))}
                    className="rag-range"
                  />
                </div>

                <div className="rag-status-inline">
                  <span className={`chip ${ragGrounded ? 'chip-ok' : 'chip-tool'} state-shift`}>
                    <span className="dot" aria-hidden="true" />
                    <span>
                      {ragGrounded ? `${matchingChunks.length} CITED` : 'INSUFFICIENT_JIRA_CONTEXT'}
                    </span>
                  </span>
                  <div className="seg" role="tablist" aria-label="ACL scope">
                    {(['backend', 'security', 'all'] as const).map((scope) => (
                      <button
                        key={scope}
                        type="button"
                        role="tab"
                        aria-selected={aclFilter === scope}
                        onClick={() => setAclFilter(scope)}
                      >
                        {scope}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rag-table-wrap">
                <table className="rag-table">
                  <thead>
                    <tr>
                      <th>Key</th>
                      <th>Section</th>
                      <th>ACL</th>
                      <th>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aclScopedChunks.map((row) => {
                      const passes = row.score >= minScore;
                      return (
                        <tr key={row.id} className={passes ? 'is-pass' : 'is-cut'}>
                          <td className="mono">
                            <strong>{row.issueKey}</strong>
                          </td>
                          <td className="mono rag-sec">{row.section}</td>
                          <td>
                            <span
                              className={`chip ${row.aclGroup === 'security' ? 'chip-semantic' : 'chip-silver'} mono`}
                            >
                              {row.aclGroup}
                            </span>
                          </td>
                          <td>
                            <div className="score-cell">
                              <div className="score-track" aria-hidden="true">
                                <div
                                  className={`score-bar${passes ? ' is-pass' : ''}`}
                                  style={{ width: `${Math.round(row.score * 100)}%` }}
                                />
                              </div>
                              <span className="mono tnum">{row.score.toFixed(2)}</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
