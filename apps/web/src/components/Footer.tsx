import { GITHUB_URL, STATUS_TICKER_ITEMS } from '../data/sandboxFixtures.js';
import { DevFlowMark } from './Icons.js';

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-clean">
        <div className="footer-brand">
          <span className="brand-mark" style={{ width: 22, height: 22 }}>
            <DevFlowMark />
          </span>
          <span>DevFlow</span>
        </div>

        <div className="footer-ticker-inline mono" aria-label="Operational status">
          {STATUS_TICKER_ITEMS.slice(0, 3).map((item) => (
            <span key={item.label} className="ticker-item">
              <span className={`tele-dot ${item.tone}`} aria-hidden="true" />
              <span>{item.value}</span>
            </span>
          ))}
        </div>

        <div className="footer-links">
          <a href="/docs" className="footer-link">
            docs
          </a>
          <a href="/llms.txt" className="footer-link">
            llms.txt
          </a>
          <a href="/sitemap.xml" className="footer-link">
            sitemap
          </a>
          <a href="/.well-known/oauth-protected-resource/mcp" className="footer-link">
            oauth
          </a>
          <a href="/mcp/health" className="footer-link">
            health
          </a>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="footer-link">
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
