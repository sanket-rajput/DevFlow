import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { type GateStepSpec, SANDBOX_TICKETS, type SandboxTicket } from '../data/sandboxFixtures.js';
import { AlertTriangleIcon, CheckCircleIcon, ClockIcon, SkipIcon, XCircleIcon } from './Icons.js';

interface LiveGateGraphProps {
  selectedKey?: SandboxTicket['key'];
  onSelectKey?: (key: SandboxTicket['key']) => void;
}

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

export function LiveGateGraph({ selectedKey, onSelectKey }: LiveGateGraphProps) {
  const [internalKey, setInternalKey] = useState<SandboxTicket['key']>('KAN-5');
  const [hasEnteredView, setHasEnteredView] = useState(false);
  const [revealCount, setRevealCount] = useState(() => (prefersReducedMotion() ? 4 : 0));
  const cardRef = useRef<HTMLDivElement | null>(null);

  const activeKey = selectedKey ?? internalKey;
  const selectedIndex = Math.max(
    0,
    SANDBOX_TICKETS.findIndex((item) => item.key === activeKey),
  );
  const ticket = SANDBOX_TICKETS[selectedIndex] ?? SANDBOX_TICKETS[0];

  function selectKey(key: SandboxTicket['key']) {
    if (onSelectKey) {
      onSelectKey(key);
    } else {
      setInternalKey(key);
    }
  }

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
    }, 460);
    return () => window.clearInterval(timer);
  }, [hasEnteredView, selectedIndex, ticket]);

  if (!ticket) {
    return null;
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = SANDBOX_TICKETS[(idx + 1) % SANDBOX_TICKETS.length];
      if (next) {
        selectKey(next.key);
      }
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev = SANDBOX_TICKETS[(idx - 1 + SANDBOX_TICKETS.length) % SANDBOX_TICKETS.length];
      if (prev) {
        selectKey(prev.key);
      }
    }
  }

  const verdictChip =
    ticket.readiness === 'READY'
      ? 'chip chip-ok state-shift'
      : ticket.readiness === 'BLOCKED'
        ? 'chip chip-tool state-shift'
        : 'chip chip-quality state-shift';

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
              onClick={() => selectKey(item.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              {item.key}
            </button>
          ))}
        </div>

        <span key={ticket.key} className={verdictChip}>
          <span className="dot" aria-hidden="true" />
          <span>{ticket.readiness === 'READY' ? 'PASS' : ticket.readiness}</span>
        </span>
      </div>

      <div className="gcanvas-clean" role="tabpanel" aria-label={`${ticket.key} gate verdict`}>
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

            return (
              <div key={step.id} className="gate-step-wrap">
                {idx > 0 ? (
                  <svg className="gate-connector" viewBox="0 0 24 16" aria-hidden="true">
                    <line
                      x1="12"
                      y1="0"
                      x2="12"
                      y2="16"
                      className={
                        step.status === 'skipped' && isRevealed
                          ? 'skipped'
                          : isActive
                            ? 'active'
                            : undefined
                      }
                    />
                    {step.status !== 'skipped' ? (
                      <circle
                        cx="12"
                        cy="0"
                        r="2.8"
                        className="gate-packet"
                        style={{ animationDelay: `${idx * 0.25}s` }}
                      />
                    ) : null}
                  </svg>
                ) : null}

                <div className={`gnode gnode-slim${stateClass}`}>
                  <div className="gnode-main">
                    <span className="gnode-ico">{stepIcon(visualState)}</span>
                    <span className="gnode-name">{step.name}</span>
                  </div>
                  <span className="gtool">{step.tool}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="verdict-footer-bar mono">
          <span>{ticket.gateAction}</span>
          <span className="verdict-meta">{ticket.jiraStatus}</span>
        </div>
      </div>
    </div>
  );
}
