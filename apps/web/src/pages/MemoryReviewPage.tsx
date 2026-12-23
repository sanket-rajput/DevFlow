import type { MemoryReviewSnapshot, ProposedJiraAction } from '../api/devflowClient.js';

interface MemoryReviewPageProps {
  memory: MemoryReviewSnapshot;
  onDecideProposal: (proposalId: string, decision: 'APPROVED' | 'REJECTED') => void;
}

function edgeChipClass(status: 'ACTIVE' | 'STALE_REVIEW' | 'SUPERSEDED'): string {
  switch (status) {
    case 'ACTIVE':
      return 'chip chip-ok';
    case 'STALE_REVIEW':
      return 'chip chip-quality';
    case 'SUPERSEDED':
      return 'chip chip-idle';
  }
}

function proposalChipClass(status: ProposedJiraAction['status']): string {
  switch (status) {
    case 'PENDING':
      return 'chip chip-silver';
    case 'APPROVED':
      return 'chip chip-ok';
    case 'REJECTED':
      return 'chip chip-tool';
  }
}

export function MemoryReviewPage({ memory, onDecideProposal }: MemoryReviewPageProps) {
  return (
    <div className="ws-body">
      <div className="ws-head">
        <h1>Memory review and approval queue</h1>
        <p>
          Audit STALE_REVIEW memory edges, SUPERSEDES chains, and drafted Jira proposals before any
          write back runs.
        </p>
      </div>

      <div className="dash-panel">
        <h2 className="dash-panel-title">Graph reveal memory edges</h2>
        {memory.edges.length === 0 ? (
          <p className="frow-desc">No memory edges recorded yet.</p>
        ) : (
          <div className="frow-list">
            {memory.edges.map((edge) => (
              <div key={edge.id} className="frow">
                <div className="frow-main">
                  <div className="frow-title mono">
                    {edge.edge_type}: {edge.source_id.slice(0, 8)} {'->'}{' '}
                    {edge.target_id.slice(0, 12)}
                  </div>
                  <div className="frow-desc">Updated {edge.updated_at}</div>
                </div>
                <span className={edgeChipClass(edge.status)}>{edge.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="dash-panel">
        <h2 className="dash-panel-title">Memory nodes and supersession chains</h2>
        {memory.nodes.length === 0 ? (
          <p className="frow-desc">No memory nodes recorded yet.</p>
        ) : (
          <div className="frow-list">
            {memory.nodes.map((node) => (
              <div key={node.id} className="frow">
                <div className="frow-main">
                  <div className="frow-title">
                    <span className="mono">{node.issue_key}</span> · {node.kind}
                  </div>
                  <div className="frow-desc">
                    {node.summary} | tier: {node.source_tier}
                    {node.superseded_by ? ` | superseded by ${node.superseded_by.slice(0, 8)}` : ''}
                  </div>
                </div>
                <span className={`chip ${node.superseded_by ? 'chip-idle' : 'chip-silver'}`}>
                  {node.superseded_by ? 'SUPERSEDED' : node.source_tier}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="dash-panel">
        <h2 className="dash-panel-title">Proposed Jira write back queue</h2>
        {memory.proposals.length === 0 ? (
          <p className="frow-desc">
            No pending write back proposals. ENABLE_JIRA_WRITEBACK stays false by default.
          </p>
        ) : (
          <div className="frow-list">
            {memory.proposals.map((proposal) => (
              <div key={proposal.id} className="frow" style={{ flexDirection: 'column' }}>
                <div
                  style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <div className="frow-main">
                    <div className="frow-title">
                      <span className="mono">{proposal.issue_key}</span> · {proposal.action_type}:{' '}
                      {proposal.summary}
                    </div>
                    <div className="frow-desc">{proposal.body_preview}</div>
                  </div>
                  <span className={proposalChipClass(proposal.status)}>{proposal.status}</span>
                </div>

                <div className="dash-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={proposal.status !== 'PENDING'}
                    onClick={() => onDecideProposal(proposal.id, 'APPROVED')}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={proposal.status !== 'PENDING'}
                    onClick={() => onDecideProposal(proposal.id, 'REJECTED')}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
