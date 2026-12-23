import { GITHUB_URL } from '../data/sandboxFixtures.js';
import { DevFlowMark } from './Icons.js';

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <span className="brand-mark" style={{ width: 20, height: 20 }}>
            <DevFlowMark />
          </span>
          <span>DevFlow MCP · Read only by default</span>
        </div>

        <div className="footer-links">
          <a href="/.well-known/oauth-protected-resource/mcp" className="footer-link">
            protected-resource
          </a>
          <a href="/.well-known/oauth-authorization-server" className="footer-link">
            auth-server
          </a>
          <a href="/mcp/health" className="footer-link">
            /mcp/health
          </a>
          <a href="/dashboard" className="footer-link">
            /dashboard
          </a>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="footer-link">
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
