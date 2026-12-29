import { type PointerEvent, useRef } from 'react';
import { MCP_ENDPOINT, type SandboxTicket } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';
import { LiveGateGraph } from './LiveGateGraph.js';

interface HeroProps {
  selectedTicketKey: SandboxTicket['key'];
  onSelectTicketKey: (key: SandboxTicket['key']) => void;
  onOpenPalette: () => void;
}

export function Hero({ selectedTicketKey, onSelectTicketKey, onOpenPalette }: HeroProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);

  function handleStageMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') {
      return;
    }
    const el = stageRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty('--tilt-y', `${(px * 9).toFixed(2)}deg`);
    el.style.setProperty('--tilt-x', `${(-py * 7).toFixed(2)}deg`);
  }

  function resetStage() {
    const el = stageRef.current;
    if (!el) {
      return;
    }
    el.style.setProperty('--tilt-y', '0deg');
    el.style.setProperty('--tilt-x', '0deg');
  }

  return (
    <section id="top" className="hero hero-clean">
      <div className="hero-grid-lines" aria-hidden="true" />
      <div className="container hero-split-clean">
        <div className="hero-copy-clean">
          <h1 className="hero-title-giant">
            Verified <span className="lime-word">specs.</span>
            <br />
            Not guesswork.
          </h1>

          <p className="hero-one-liner">
            The MCP readiness gate between Jira and your coding agent.
          </p>

          <div className="hero-actions-clean">
            <a href="#connect" className="btn btn-primary btn-md">
              Connect MCP
            </a>
            <button type="button" className="btn btn-md" onClick={onOpenPalette}>
              <span>Try Gate</span>
              <kbd className="hero-kbd">⌘K</kbd>
            </button>
          </div>

          <div className="endpoint-bar" aria-label="Production MCP endpoint">
            <code className="endpoint-url">{MCP_ENDPOINT}</code>
            <CopyButton value={MCP_ENDPOINT} label="Copy" />
          </div>
        </div>

        <div
          ref={stageRef}
          className="hero-stage-3d"
          onPointerMove={handleStageMove}
          onPointerLeave={resetStage}
        >
          <div className="hero-layer-back" aria-hidden="true" />
          <div className="hero-layer-mid" aria-hidden="true" />
          <div className="hero-card-3d">
            <LiveGateGraph selectedKey={selectedTicketKey} onSelectKey={onSelectTicketKey} />
          </div>
        </div>
      </div>
    </section>
  );
}
