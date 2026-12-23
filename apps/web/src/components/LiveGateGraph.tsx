import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { type GateStepSpec, SANDBOX_TICKETS } from '../data/sandboxFixtures.js';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  ReplayIcon,
  SkipIcon,
  XCircleIcon,
} from './Icons.js';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function stepIcon(visualState: 'pending' | 'active' | GateStepSpec['status']) {
  if (visualState === 'active' || visualState === 'pending') {
    return <ClockIcon />;
  }
  if (visualState === 'ok') {
    return <CheckCircleIcon />;
  }
  if (visualState === 'blocked') {
    return <XCircleIcon />;
  }
  if (visualState === 'ambiguous') {
    return <AlertTriangleIcon />;
  }
  return <SkipIcon />;
}

export function LiveGateGraph() {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [hasEnteredView, setHasEnteredView] = useState(false);
  const [revealCount, setRevealCount] = useState(() => (prefersReducedMotion() ? 4 : 0));
  const [replayNonce, setReplayNonce] = useState(0);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const ticket = SANDBOX_TICKETS[selectedIndex] ?? SANDBOX_TICKETS[0];

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setHasEnteredView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasEnteredView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!hasEnteredView || !ticket) {
      return;
    }
    if (prefersReducedMotion()) {
      setRevealCount(ticket.steps.length);
      return;
    }

    setRevealCount(0);
    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      setRevealCount(step);
      if (step >= ticket.steps.length) {
        window.clearInterval(timer);
      }
    }, 600);

    return () => window.clearInterval(timer);
  }, [hasEnteredView, selectedIndex, replayNonce, ticket]);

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

  const verdictChip =
    ticket.readiness === 'READY'
      ? 'chip chip-ok'
      : ticket.readiness === 'BLOCKED'
        ? 'chip chip-tool'
        : 'chip chip-quality';

  return (
    <div ref={cardRef} className="gwrap" aria-label="Live readiness gate trace">
      <div className="gbar">
        <div className="gbar-tabs" role="tablist" aria-label="Sample Jira tickets">
          {SANDBOX_TICKETS.map((item, idx) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={idx === selectedIndex}
              className="gbar-tab"
              onClick={() => setSelectedIndex(idx)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              {item.key}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={verdictChip}>
            <span className="dot" aria-hidden="true" />
            <span>{ticket.readiness}</span>
          </span>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            onClick={() => setReplayNonce((n) => n + 1)}
            aria-label={`Replay gate animation for ${ticket.key}`}
            title="Replay sequence"
          >
            <ReplayIcon />
          </button>
        </div>
      </div>

      <div className="gcanvas" role="tabpanel" aria-label={`${ticket.key} gate execution graph`}>
        <span className="gtick tl" aria-hidden="true" />
        <span className="gtick tr" aria-hidden="true" />
        <span className="gtick bl" aria-hidden="true" />
        <span className="gtick br" aria-hidden="true" />

        <div className="gate-flow">
          {ticket.steps.map((step, idx) => {
            const isRevealed = idx < revealCount;
            const isActive = idx === revealCount && revealCount < ticket.steps.length;
            const visualState: 'pending' | 'active' | GateStepSpec['status'] = isRevealed
              ? step.status
              : isActive
                ? 'active'
                : 'pending';

            const stateClass =
              visualState === 'active'
                ? ' is-active'
                : visualState === 'ok'
                  ? ' is-ok'
                  : visualState === 'blocked'
                    ? ' is-blocked'
                    : visualState === 'ambiguous'
                      ? ' is-ambiguous'
                      : visualState === 'skipped'
                        ? ' is-skipped'
                        : '';

            const lineClass =
              step.status === 'skipped' && isRevealed ? 'skipped' : isActive ? 'active' : undefined;

            return (
              <div key={step.id} className="gate-step-wrap">
                {idx > 0 ? (
                  <svg className="gate-connector" viewBox="0 0 24 20" aria-hidden="true">
                    <line x1="12" y1="0" x2="12" y2="20" className={lineClass} />
                    {step.status !== 'skipped' ? (
                      <circle
                        cx="12"
                        cy="0"
                        r="3"
                        className="gate-packet"
                        style={{ animationDelay: `${idx * 0.28}s` }}
                      />
                    ) : null}
                  </svg>
                ) : null}

                <div className={`gnode${stateClass}`}>
                  <div className="gnode-main">
                    <span className="gnode-ico">{stepIcon(visualState)}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="gnode-name">
                        {step.id} {step.name}
                      </div>
                      <div className="gnode-detail">{step.detail}</div>
                    </div>
                  </div>
                  <span className="gtool">{step.tool}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="glegend">
        <div className="glegend-items">
          <span className="glegend-key">
            <span className="glegend-swatch ok" aria-hidden="true" />
            Passed
          </span>
          <span className="glegend-key">
            <span className="glegend-swatch blocked" aria-hidden="true" />
            Blocked
          </span>
          <span className="glegend-key">
            <span className="glegend-swatch ambiguous" aria-hidden="true" />
            Ambiguous
          </span>
          <span className="glegend-key">
            <span className="glegend-swatch skipped" aria-hidden="true" />
            Skipped
          </span>
        </div>
        <span className="mono">Sample from Jira KAN</span>
      </div>
    </div>
  );
}
