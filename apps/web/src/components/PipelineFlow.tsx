import { useState } from 'react';
import { ARCH_EDGES, ARCH_NODES, PIPELINE_STEPS } from '../data/sandboxFixtures.js';

export function PipelineFlow() {
  const [activeIndex, setActiveIndex] = useState(0);
  const currentStep = PIPELINE_STEPS[activeIndex] ?? PIPELINE_STEPS[0];

  return (
    <section id="how" className="section">
      <div className="container">
        <div className="section-head-slim">
          <h2 className="section-title-slim">
            One clean <em>pipeline.</em>
          </h2>
          <div className="async-chain mono" role="tablist" aria-label="Pipeline stages">
            {PIPELINE_STEPS.map((step, idx) => (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                className={`async-pill${idx === activeIndex ? ' is-active' : ''}`}
                onClick={() => setActiveIndex(idx)}
              >
                0{idx + 1} {step.asyncState}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-card arch-card-hero">
          <div className="arch-svg-wrap">
            <svg
              viewBox="0 0 610 314"
              className="arch-svg"
              role="img"
              aria-label="DevFlow architecture topology connecting Jira Cloud, worker, pgvector, web consent, MCP server, and AI Agent"
            >
              <defs>
                <pattern id="dfDotGrid" width="22" height="22" patternUnits="userSpaceOnUse">
                  <circle cx="2" cy="2" r="1.15" fill="var(--dot)" />
                </pattern>
                <pattern
                  id="dfTealHatch"
                  width="10"
                  height="10"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(-45)"
                >
                  <rect width="10" height="10" fill="#7ec8c6" />
                  <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(16,37,37,0.16)" strokeWidth="2" />
                </pattern>
              </defs>

              <rect width="610" height="314" fill="url(#dfDotGrid)" rx="12" />

              {ARCH_EDGES.map((edge) => {
                const active = currentStep?.activeEdges.includes(edge.id) ?? false;
                return (
                  <g key={edge.id}>
                    <path
                      d={edge.d}
                      className={`arch-edge${active ? ' is-active' : ''}`}
                      fill="none"
                    />
                    {active ? (
                      <circle r="4.5" className="arch-packet">
                        <animateMotion dur="1.5s" repeatCount="indefinite" path={edge.d} />
                      </circle>
                    ) : null}
                    <text x={edge.lx} y={edge.ly} textAnchor="middle" className="arch-edge-lbl">
                      {edge.label}
                    </text>
                  </g>
                );
              })}

              {ARCH_NODES.map((node) => {
                const active = currentStep?.activeNodes.includes(node.id) ?? false;
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    className={`arch-node tone-${node.tone}${active ? ' is-active' : ''}`}
                  >
                    <rect
                      width={node.w}
                      height={node.h}
                      rx="10"
                      className="arch-node-bg"
                      fill={node.tone === 'lime' && active ? 'url(#dfTealHatch)' : undefined}
                    />
                    <text x="14" y="25" className="arch-node-title">
                      {node.label}
                    </text>
                    <text x="14" y="42" className="arch-node-sub">
                      {node.sub}
                    </text>
                    <circle
                      cx={node.w - 14}
                      cy="16"
                      r="3.8"
                      className={`arch-node-dot${active ? ' is-active' : ''}`}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="arch-foot-slim">
            <span className="arch-foot-title">{currentStep?.title}</span>
            <span className="chip chip-silver mono">{currentStep?.tool}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
