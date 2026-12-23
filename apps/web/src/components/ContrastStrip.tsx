import type { PointerEvent } from 'react';

function handleSpotlight(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`);
  event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`);
}

export function ContrastStrip() {
  return (
    <section id="contrast" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-coord">01 // WHY A GATE</span>
            <h2 className="section-title">What changes before your agent writes code</h2>
            <p className="section-desc">
              Raw Jira descriptions hide blockers and prompt injection. DevFlow separates untrusted
              text from verified readiness verdicts.
            </p>
          </div>
          <span className="sample-note">Comparison on KAN-6</span>
        </div>

        <div className="contrast-grid">
          <article className="contrast-pane is-before spot-card" onPointerMove={handleSpotlight}>
            <div className="contrast-head">
              <h3 className="contrast-title">
                Without DevFlow: <em>guesswork</em>
              </h3>
              <span className="chip chip-tool">No gate</span>
            </div>
            <p className="section-desc" style={{ fontSize: 13.5 }}>
              The coding agent pastes the ticket description straight into context, ignores linked
              Jira status, and begins editing schema files while KAN-7 is still open.
            </p>
            <pre className="contrast-terminal" aria-label="Example without DevFlow">
              <code>
                <span className="ct-bad">x</span> Skipped issue_links check{'\n'}
                <span className="ct-bad">x</span> Missed blocker KAN-7 (To Do){'\n'}
                <span className="ct-bad">x</span> Raw description mixed into prompt{'\n'}
                <span className="ct-bad">!</span> Generated code against unfinalized quota schema
              </code>
            </pre>
          </article>

          <article className="contrast-pane is-after spot-card" onPointerMove={handleSpotlight}>
            <div className="contrast-head">
              <h3 className="contrast-title">
                With DevFlow: <em>verified</em>
              </h3>
              <span className="chip chip-ok">HALT_CODING</span>
            </div>
            <p className="section-desc" style={{ fontSize: 13.5 }}>
              Your agent calls verify_ticket_readiness first, wraps ticket prose inside untrusted
              delimiters, and returns the blocking dependency before touching a single file.
            </p>
            <pre className="contrast-terminal" aria-label="Example with DevFlow">
              <code>
                <span className="ct-ok">+</span> Wrapped text in &lt;untrusted_jira_text&gt;{'\n'}
                <span className="ct-warn">!</span> Detected KAN-6 is_blocked_by KAN-7 (To Do){'\n'}
                <span className="ct-accent">*</span> Verdict: BLOCKED / HALT_CODING{'\n'}
                <span className="ct-ok">+</span> Cited [KAN-6 | summary_description | 2026-12-21]
              </code>
            </pre>
          </article>
        </div>
      </div>
    </section>
  );
}
