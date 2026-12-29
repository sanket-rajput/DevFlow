import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { MCP_TOOL_INDEX, SANDBOX_TICKETS, type SandboxTicket } from '../data/sandboxFixtures.js';
import { CopyButton } from './CopyButton.js';

interface CommandGatePaletteProps {
  isOpen: boolean;
  selectedKey: SandboxTicket['key'];
  onSelectTicket: (key: SandboxTicket['key']) => void;
  onClose: () => void;
}

interface NavJump {
  id: string;
  label: string;
  href: string;
}

const NAV_JUMPS: readonly NavJump[] = [
  { id: 'tour', label: 'Jump to 40s Product Tour', href: '#tour' },
  { id: 'demo', label: 'Jump to Live Mechanics Lab', href: '#demo' },
  { id: 'how', label: 'Jump to Pipeline Scrollytelling', href: '#how' },
  { id: 'security', label: 'Jump to Security Bento', href: '#security' },
  { id: 'connect', label: 'Jump to Connect in 30 Seconds', href: '#connect' },
];

export function CommandGatePalette({
  isOpen,
  selectedKey,
  onSelectTicket,
  onClose,
}: CommandGatePaletteProps) {
  const [query, setQuery] = useState('');
  const [activeTicketKey, setActiveTicketKey] = useState<SandboxTicket['key']>(selectedKey);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveTicketKey(selectedKey);
  }, [selectedKey]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setQuery('');
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const normalized = query.trim().toLowerCase();
  const filteredTickets = SANDBOX_TICKETS.filter(
    (item) =>
      !normalized ||
      item.key.toLowerCase().includes(normalized) ||
      item.summary.toLowerCase().includes(normalized) ||
      item.readiness.toLowerCase().includes(normalized),
  );
  const filteredTools = MCP_TOOL_INDEX.filter(
    (tool) =>
      !normalized ||
      tool.name.toLowerCase().includes(normalized) ||
      tool.role.toLowerCase().includes(normalized),
  ).slice(0, 4);

  const previewTicket =
    SANDBOX_TICKETS.find((item) => item.key === activeTicketKey) ?? SANDBOX_TICKETS[0];

  function handleTicketPick(key: SandboxTicket['key']) {
    setActiveTicketKey(key);
    onSelectTicket(key);
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && filteredTickets[0]) {
      event.preventDefault();
      handleTicketPick(filteredTickets[0].key);
    }
  }

  const badgeClass =
    previewTicket?.readiness === 'READY'
      ? 'chip chip-ok'
      : previewTicket?.readiness === 'BLOCKED'
        ? 'chip chip-tool'
        : 'chip chip-quality';

  return (
    <div
      className="cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="DevFlow readiness gate command palette"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="cmdk-dialog">
        <div className="cmdk-head">
          <span className="cmdk-kbd">⌘K</span>
          <input
            ref={inputRef}
            type="text"
            className="cmdk-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Run readiness check on KAN-5, KAN-6, KAN-8 or search tools..."
            aria-label="Search tickets or MCP tools"
          />
          <button type="button" className="cmdk-esc" onClick={onClose}>
            Esc
          </button>
        </div>

        <div className="cmdk-grid">
          <div className="cmdk-list">
            <div className="cmdk-group-label">Simulate ticket gate</div>
            {filteredTickets.length === 0 ? (
              <div className="cmdk-empty">No matching sample ticket.</div>
            ) : (
              filteredTickets.map((item) => {
                const isSelected = item.key === activeTicketKey;
                const dotTone =
                  item.readiness === 'READY' ? 'ok' : item.readiness === 'BLOCKED' ? 'bad' : 'warn';
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`cmdk-row${isSelected ? ' is-active' : ''}`}
                    onClick={() => handleTicketPick(item.key)}
                  >
                    <div className="cmdk-row-main">
                      <span className="mono cmdk-key">{item.key}</span>
                      <span className="cmdk-summary">{item.summary}</span>
                    </div>
                    <span className={`stat ${dotTone}`}>
                      <i aria-hidden="true" />
                      <span>{item.readiness}</span>
                    </span>
                  </button>
                );
              })
            )}

            <div className="cmdk-group-label" style={{ marginTop: 12 }}>
              MCP tools
            </div>
            {filteredTools.map((tool) => (
              <a key={tool.name} href="#connect" className="cmdk-row" onClick={onClose}>
                <div className="cmdk-row-main">
                  <span className="mono cmdk-key">{tool.name}</span>
                  <span className="cmdk-summary">{tool.gate}</span>
                </div>
                <span className="mono cmdk-meta">jump</span>
              </a>
            ))}

            <div className="cmdk-group-label" style={{ marginTop: 12 }}>
              Navigation
            </div>
            {NAV_JUMPS.map((jump) => (
              <a key={jump.id} href={jump.href} className="cmdk-row" onClick={onClose}>
                <span className="cmdk-summary">{jump.label}</span>
                <span className="mono cmdk-meta">#{jump.id}</span>
              </a>
            ))}
          </div>

          {previewTicket ? (
            <div className="cmdk-preview">
              <div className="cmdk-preview-head">
                <span className="mono">{previewTicket.key} verdict</span>
                <span className={badgeClass}>
                  <span className="dot" aria-hidden="true" />
                  <span>{previewTicket.gateAction}</span>
                </span>
              </div>

              <h3 className="cmdk-preview-title">{previewTicket.summary}</h3>
              <p className="cmdk-preview-sub">{previewTicket.linksLabel}</p>

              <div className="cmdk-prompt-box">
                <div className="cmdk-prompt-head">
                  <span className="mono">Generated agent instruction</span>
                  <CopyButton value={previewTicket.generatedPrompt} label="Copy" />
                </div>
                <p className="mono cmdk-prompt-text">{previewTicket.generatedPrompt}</p>
              </div>

              <div className="cmdk-preview-foot">
                <span className="citation-chip">{previewTicket.citation}</span>
                <a href="#demo" className="btn btn-primary btn-sm" onClick={onClose}>
                  Open full contract
                </a>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
