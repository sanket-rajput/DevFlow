import { type PointerEvent, useState } from 'react';
import { SECURITY_PROOF_ROWS } from '../data/sandboxFixtures.js';
import { ArrowUpRightIcon } from './Icons.js';

function handleSpotlight(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`);
  event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`);
}

export function SecurityBento() {
  const [byokStrict, setByokStrict] = useState(true);
  const [writeback, setWriteback] = useState(false);
  const [legacyBearer, setLegacyBearer] = useState(false);
  const [activeKeyVer, setActiveKeyVer] = useState<'v1' | 'v2'>('v2');

  const statusText = writeback
    ? '403 Writeback blocked'
    : byokStrict && !legacyBearer
      ? '401 OAuth 2.1 required'
      : byokStrict && legacyBearer
        ? '200 Scoped jira:read'
        : '200 Dev fallback';

  return (
    <section id="security" className="section">
      <div className="container">
        <div className="section-head-slim">
          <h2 className="section-title-slim">
            Built to <em>fail closed.</em>
          </h2>
          <span className="chip chip-silver mono">Zero raw tokens in JWTs</span>
        </div>

        <div className="bento-grid-slim">
          {/* Clerk visual auth card */}
          <article className="bento-card bento-span-4 spot-card" onPointerMove={handleSpotlight}>
            <div className="bento-head">
              <span className="mono bento-kicker">OAuth 2.1</span>
              <span className="chip chip-ok mono">PKCE S256</span>
            </div>
            <div className="mini-consent-card">
              <span className="mono" style={{ fontWeight: 700, fontSize: 12 }}>
                Claude Desktop
              </span>
              <div className="mini-consent-chips">
                <span className="chip chip-lime mono">jira:read</span>
                <span className="chip chip-semantic mono">tenant:9f2c</span>
              </div>
            </div>
          </article>

          {/* Tailwind live policy toggles */}
          <article className="bento-card bento-span-4 spot-card" onPointerMove={handleSpotlight}>
            <div className="bento-head">
              <span className="mono bento-kicker">Policy</span>
              <span className={`chip ${writeback ? 'chip-tool' : 'chip-ok'} mono state-shift`}>
                {statusText}
              </span>
            </div>
            <div className="flag-toggle-row">
              <button
                type="button"
                className={`flag-chip${byokStrict ? ' is-on' : ''}`}
                onClick={() => setByokStrict((v) => !v)}
              >
                <span className="mono">BYOK</span>
              </button>
              <button
                type="button"
                className={`flag-chip${writeback ? ' is-warn' : ''}`}
                onClick={() => setWriteback((v) => !v)}
              >
                <span className="mono">WRITEBACK</span>
              </button>
              <button
                type="button"
                className={`flag-chip${legacyBearer ? ' is-on' : ''}`}
                onClick={() => setLegacyBearer((v) => !v)}
              >
                <span className="mono">LEGACY</span>
              </button>
            </div>
          </article>

          {/* PlanetScale dual-key rotation mini visual */}
          <article className="bento-card bento-span-4 spot-card" onPointerMove={handleSpotlight}>
            <div className="bento-head">
              <span className="mono bento-kicker">AES-256-GCM</span>
              <div className="seg" role="tablist" aria-label="Vault key">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeKeyVer === 'v1'}
                  onClick={() => setActiveKeyVer('v1')}
                >
                  v1
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeKeyVer === 'v2'}
                  onClick={() => setActiveKeyVer('v2')}
                >
                  v2
                </button>
              </div>
            </div>
            <div className="vault-mini mono">
              <span className="chip chip-silver">kid: {activeKeyVer}</span>
              <span className="rc-arrow">{'->'}</span>
              <span className="chip chip-lime">
                {activeKeyVer === 'v2' ? 'zero lockout' : 'decrypt only'}
              </span>
            </div>
          </article>
        </div>

        {/* Anthropic minimal source-code proof rows */}
        <div className="proof-ledger-slim" role="list" aria-label="Security source proofs">
          {SECURITY_PROOF_ROWS.map((row) => (
            <a
              key={row.id}
              href={row.proofUrl}
              target="_blank"
              rel="noreferrer"
              className="proof-row-slim"
              role="listitem"
            >
              <span className="mono proof-id">{row.id}</span>
              <span className="proof-slim-title">{row.title}</span>
              <span className="mono proof-slim-file">
                {row.proofLabel}
                <ArrowUpRightIcon />
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
