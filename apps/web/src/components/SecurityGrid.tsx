import type { PointerEvent } from 'react';
import { SECURITY_CELLS } from '../data/sandboxFixtures.js';
import { ArrowUpRightIcon } from './Icons.js';

function signalStatClass(signal: 'iris' | 'ok' | 'quality' | 'coherence'): string {
  if (signal === 'ok') {
    return 'stat ok';
  }
  if (signal === 'quality') {
    return 'stat warn';
  }
  return 'stat accent';
}

function handleSpotlight(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`);
  event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`);
}

export function SecurityGrid() {
  return (
    <section id="security" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-coord">06 // PROOF</span>
            <h2 className="section-title">Security controls you can inspect</h2>
            <p className="section-desc">
              Every claim links straight to the source file enforcing it. Write back stays disabled
              by default under ENABLE_JIRA_WRITEBACK=false.
            </p>
          </div>
        </div>

        <div className="security-ledger">
          {SECURITY_CELLS.map((cell) => (
            <article
              key={cell.index}
              className="security-cell spot-card"
              onPointerMove={handleSpotlight}
            >
              <div className="security-head">
                <span className={signalStatClass(cell.signal)}>
                  <i aria-hidden="true" />
                  <span className="mono">{cell.index}</span>
                </span>
              </div>
              <h3 className="security-title">{cell.title}</h3>
              <p className="security-desc">{cell.desc}</p>
              <a href={cell.proofUrl} target="_blank" rel="noreferrer" className="proof-link">
                <span>{cell.proofLabel}</span>
                <ArrowUpRightIcon />
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
