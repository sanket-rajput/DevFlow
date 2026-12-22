import { GITHUB_URL } from '../data/sandboxFixtures.js';
import { DevFlowMark } from './Icons.js';

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div className="footer-meta">
          <DevFlowMark />
          <span>DevFlow · Jira context and memory MCP server</span>
        </div>

        <div className="footer-links">
          <a
            href="/.well-known/oauth-protected-resource/mcp"
            className="footer-link"
            target="_blank"
            rel="noopener noreferrer"
          >
            /.well-known/oauth-protected-resource/mcp
          </a>
          <a
            href="/.well-known/oauth-authorization-server"
            className="footer-link"
            target="_blank"
            rel="noopener noreferrer"
          >
            /.well-known/oauth-authorization-server
          </a>
          <a href="/mcp/health" className="footer-link" target="_blank" rel="noopener noreferrer">
            /mcp/health
          </a>
          <a href={GITHUB_URL} className="footer-link" target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
