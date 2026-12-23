import { useEffect, useRef, useState } from 'react';
import { HOW_IT_WORKS_STEPS } from '../data/sandboxFixtures.js';

export function HowItWorks() {
  const [visible, setVisible] = useState(false);
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = gridRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section id="how" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-coord">03 // FLOW</span>
            <h2 className="section-title">How the gate works</h2>
            <p className="section-desc">
              Progressive context loading keeps token budgets small and prevents edits on blocked or
              underspecified Jira issues.
            </p>
          </div>
        </div>

        <div ref={gridRef} className={`hiw-grid${visible ? ' is-visible' : ''}`}>
          <div className="hiw-track" aria-hidden="true">
            <div className="hiw-fill" />
          </div>

          {HOW_IT_WORKS_STEPS.map((step) => (
            <div key={step.num} className="hiw-step">
              <span className="hiw-dot" aria-hidden="true" />
              <div className="hiw-num">{step.num}</div>
              <h3 className="hiw-title">{step.title}</h3>
              <p className="hiw-desc">{step.detail}</p>
              <span className="chip chip-silver mono">{step.tool}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
