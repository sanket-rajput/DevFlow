import type { RagQueryResponse } from '@devflow/shared/schemas';
import { useState } from 'react';
import { queryRagLab } from '../api/devflowClient.js';
import { CopyButton } from '../components/CopyButton.js';
import { CodeGutter } from '../components/JsonHighlight.js';

export function RagCitationLabPage() {
  const [question, setQuestion] = useState(
    'How should webhook HMAC signature verification reject missing headers?',
  );
  const [minScore, setMinScore] = useState(0.45);
  const [response, setResponse] = useState<RagQueryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  async function runQuery(targetQuestion: string, threshold: number) {
    setLoading(true);
    try {
      const result = await queryRagLab(targetQuestion, threshold);
      setResponse(result);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="ws-body">
      <div className="ws-head">
        <h1>RAG citation lab</h1>
        <p>
          Test grounded Jira retrieval, similarity cutoffs, wrapped chunk text, and strict
          INSUFFICIENT_JIRA_CONTEXT abstention.
        </p>
      </div>

      <div className="dash-panel">
        <label htmlFor="rag-q" className="tile-label">
          Follow up question
        </label>
        <input
          id="rag-q"
          className="inp"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              void runQuery(question, minScore);
            }
          }}
          placeholder="Ask a question grounded in indexed Jira tickets"
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <label htmlFor="rag-score" className="tile-label">
              Minimum similarity threshold
            </label>
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink)' }}>
              {minScore.toFixed(2)}
            </span>
          </div>
          <input
            id="rag-score"
            className="range-inp"
            type="range"
            min={0.1}
            max={0.95}
            step={0.05}
            value={minScore}
            onChange={(e) => setMinScore(Number(e.target.value))}
          />
        </div>

        <div className="dash-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={loading}
            onClick={() => void runQuery(question, minScore)}
          >
            {loading ? 'Searching' : 'Run grounded query'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={loading}
            onClick={() => {
              const offTopic = 'How do we configure Kubernetes cert-manager TLS issuers?';
              setQuestion(offTopic);
              void runQuery(offTopic, minScore);
            }}
          >
            Test abstention
          </button>
        </div>
      </div>

      {!response ? (
        <div className="empty-box">
          <h3>No query executed yet</h3>
          <p>Run a grounded query to inspect cosine scores and citations, or test abstention.</p>
        </div>
      ) : response.status === 'INSUFFICIENT_JIRA_CONTEXT' ? (
        <div className="banner b-quality">
          <div>
            <h2 className="banner-title">INSUFFICIENT_JIRA_CONTEXT</h2>
            <p className="banner-desc">
              {response.reason} Checked projects: [
              {response.checked_scope.allowed_projects.join(', ')}
              ], groups: [{response.checked_scope.allowed_groups.join(', ')}].
            </p>
          </div>
          <span className="chip chip-quality">Abstained</span>
        </div>
      ) : (
        <>
          <div className="banner b-ok">
            <div>
              <h2 className="banner-title">Grounded match: {response.chunks.length} chunk(s)</h2>
              <p className="banner-desc">
                All returned chunks passed the minimum similarity threshold within caller ACL scope.
              </p>
            </div>
            <span className="chip chip-ok">OK</span>
          </div>

          <div className="dash-panel">
            <h2 className="dash-panel-title">Citations</h2>
            <div className="frow-list">
              {response.citations.map((citation) => (
                <div key={`${citation.issue_key}-${citation.source_id}`} className="frow">
                  <div className="frow-main">
                    <div className="frow-title mono">{citation.label}</div>
                    <div className="frow-desc mono">source_id: {citation.source_id}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {response.chunks.map((chunk) => (
            <div key={chunk.id} className="dash-panel">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                  {chunk.issue_key} / {chunk.section} ({chunk.source_id})
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="chip chip-ok mono">score {(chunk.score ?? 0).toFixed(3)}</span>
                  <CopyButton value={chunk.content} label="Copy" />
                </div>
              </div>
              <CodeGutter code={chunk.content} />
              <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                ACL: {chunk.acl_groups.join(', ') || 'public'} · updated {chunk.updated_at}
              </span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
