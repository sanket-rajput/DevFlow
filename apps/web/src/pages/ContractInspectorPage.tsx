import { useState } from 'react';
import {
  type IssueInspectionBundle,
  inspectIssueContract,
  listAvailableIssueKeys,
} from '../api/devflowClient.js';
import { CopyButton } from '../components/CopyButton.js';
import { CodeGutter } from '../components/JsonHighlight.js';

export function ContractInspectorPage() {
  const availableKeys = listAvailableIssueKeys();
  const [queryKey, setQueryKey] = useState('DEV-142');
  const [bundle, setBundle] = useState<IssueInspectionBundle | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleLookup(targetKey: string) {
    const trimmed = targetKey.trim().toUpperCase();
    if (!trimmed) {
      return;
    }
    setQueryKey(trimmed);
    setHasSearched(true);
    setLoading(true);
    try {
      const result = await inspectIssueContract(trimmed);
      setBundle(result);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="ws-body">
      <div className="ws-head">
        <h1>Contract and frontier inspector</h1>
        <p>
          Inspect sanitized requirement contracts, readiness gates, content hashes, and frontier
          counts.
        </p>
      </div>

      <div className="dash-panel">
        <div className="inp-row">
          <input
            className="inp"
            type="text"
            value={queryKey}
            onChange={(e) => setQueryKey(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void handleLookup(queryKey);
              }
            }}
            placeholder="Jira issue key (for example KAN-5 or DEV-142)"
            aria-label="Jira issue key"
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={loading}
            onClick={() => void handleLookup(queryKey)}
          >
            {loading ? 'Loading' : 'Inspect'}
          </button>
        </div>

        <div className="fixture-row">
          <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Offline fixtures:</span>
          {availableKeys.map((key) => (
            <button
              key={key}
              type="button"
              className={`fixture-chip${bundle?.contract.issue_key === key ? ' active' : ''}`}
              onClick={() => void handleLookup(key)}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {!hasSearched ? (
        <div className="empty-box">
          <h3>Select a Jira issue key to inspect</h3>
          <p>
            Choose DEV-142 (READY), DEV-143 (BLOCKED), DEV-144 (AMBIGUOUS), or enter a live key.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleLookup('DEV-142')}
          >
            Load DEV-142
          </button>
        </div>
      ) : !bundle ? (
        <div className="empty-box">
          <h3>Issue {queryKey} not found</h3>
          <p>No contract exists in the current ACL scope or offline fixture set.</p>
        </div>
      ) : (
        <>
          <div
            className={`banner ${
              bundle.readiness.status === 'READY'
                ? 'b-ok'
                : bundle.readiness.status === 'BLOCKED'
                  ? 'b-tool'
                  : 'b-quality'
            }`}
          >
            <div>
              <h2 className="banner-title">
                {bundle.contract.issue_key}: {bundle.readiness.status}
              </h2>
              <p className="banner-desc">{bundle.readiness.reasons.join(' ')}</p>
            </div>
            <span
              className={`chip ${
                bundle.readiness.status === 'READY'
                  ? 'chip-ok'
                  : bundle.readiness.status === 'BLOCKED'
                    ? 'chip-tool'
                    : 'chip-quality'
              }`}
            >
              <span className="dot" aria-hidden="true" />
              <span>{bundle.readiness.status}</span>
            </span>
          </div>

          <div className="dash-two-col">
            <div className="dash-panel">
              <h2 className="dash-panel-title">{bundle.contract.summary}</h2>
              <div className="kv-list" style={{ marginBottom: 0 }}>
                <div className="kv-row">
                  <span className="kv-k">Status</span>
                  <span className="kv-v">{bundle.contract.status}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Priority</span>
                  <span className="kv-v">{bundle.contract.priority ?? 'Unset'}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Epic key</span>
                  <span className="kv-v">{bundle.contract.epic_key ?? 'None'}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">ACL groups</span>
                  <span className="kv-v">
                    {bundle.contract.acl_groups.length > 0
                      ? bundle.contract.acl_groups.join(', ')
                      : 'Project public'}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Updated</span>
                  <span className="kv-v">{bundle.contract.updated_at}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Hash</span>
                  <span className="kv-v">{bundle.contract.content_hash.slice(0, 20)}...</span>
                </div>
              </div>
            </div>

            <div className="dash-panel">
              <h2 className="dash-panel-title">1 hop frontier summary</h2>
              <div className="kv-list" style={{ marginBottom: 0 }}>
                <div className="kv-row">
                  <span className="kv-k">Blockers</span>
                  <span className="kv-v">{bundle.frontier.blocker_count}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Open keys</span>
                  <span className="kv-v">
                    {bundle.frontier.open_blocker_keys.length > 0
                      ? bundle.frontier.open_blocker_keys.join(', ')
                      : 'None'}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Memory</span>
                  <span className="kv-v">{bundle.frontier.memory_node_count} nodes</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">Stale edges</span>
                  <span className="kv-v">{bundle.frontier.stale_memory_count}</span>
                </div>
              </div>

              <div className="gate-group" style={{ marginBottom: 0 }}>
                <h3 className="gate-group-title">Missing fields</h3>
                {bundle.contract.missing_fields.length === 0 ? (
                  <p className="frow-desc">All required fields present.</p>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {bundle.contract.missing_fields.map((field) => (
                      <span key={field} className="chip chip-quality mono">
                        {field}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="dash-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="dash-panel-title">Sanitized description</h2>
              <CopyButton value={bundle.contract.description_clean} label="Copy" />
            </div>
            <CodeGutter code={bundle.contract.description_clean} />
          </div>

          <div className="dash-two-col">
            <div className="dash-panel">
              <h2 className="dash-panel-title">Acceptance criteria</h2>
              {bundle.contract.acceptance_criteria.length === 0 ? (
                <p className="frow-desc">No acceptance criteria extracted.</p>
              ) : (
                <ul className="gate-list">
                  {bundle.contract.acceptance_criteria.map((item) => (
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

            <div className="dash-panel">
              <h2 className="dash-panel-title">Checklist and constraints</h2>
              {bundle.readiness.clarification_checklist.length === 0 &&
              bundle.contract.constraints.length === 0 ? (
                <p className="frow-desc">Ready to implement with no open clarifications.</p>
              ) : (
                <div className="frow-list">
                  {bundle.readiness.clarification_checklist.map((item) => (
                    <div key={item} className="frow">
                      <span className="frow-main frow-title">{item}</span>
                      <span className="chip chip-quality">Action</span>
                    </div>
                  ))}
                  {bundle.contract.constraints.map((item) => (
                    <div key={item} className="frow">
                      <span className="frow-main frow-title">{item}</span>
                      <span className="chip chip-silver">Constraint</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
