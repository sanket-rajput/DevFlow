import { CompassIcon, LockIcon, ShieldIcon, TerminalGuardIcon } from './Icons.js';

const SECURITY_ITEMS = [
  {
    icon: ShieldIcon,
    title: 'OAuth 2.1 and PKCE S256',
    desc: 'RFC 9728 protected resource discovery, CIMD and DCR, one time authorization codes, and rotating refresh tokens bound to the MCP audience.',
  },
  {
    icon: LockIcon,
    title: 'AES-256-GCM Vault',
    desc: 'Jira credentials stay encrypted at rest with fresh 96 bit IVs and auth tags. Raw tokens never appear in JWTs, logs, or tool responses.',
  },
  {
    icon: TerminalGuardIcon,
    title: 'Injection Shield',
    desc: 'Atlassian Document Format converts to plain Markdown, override instructions are stripped, and untrusted ticket text stays wrapped in <untrusted_jira_text>.',
  },
  {
    icon: CompassIcon,
    title: 'Grounded Abstention',
    desc: 'Project ACLs and similarity thresholds run before LIMIT in pgvector. DevFlow returns INSUFFICIENT_JIRA_CONTEXT instead of guessing missing specs.',
  },
] as const;

export function SecurityGrid() {
  return (
    <section id="security" className="section">
      <div className="container">
        <div className="section-header">
          <span className="section-kicker">Security Model</span>
          <h2 className="section-title">Enforced on the server, not in the prompt</h2>
          <p className="section-desc">
            Webhook HMAC verification, encrypted credential storage, and vector ACL filtering all
            run inside DevFlow before any ticket context reaches your agent.
          </p>
        </div>

        <div className="security-grid">
          {SECURITY_ITEMS.map(({ icon: Icon, title, desc }) => (
            <article key={title} className="security-card">
              <div className="security-icon">
                <Icon />
              </div>
              <h3 className="security-title">{title}</h3>
              <p className="security-desc">{desc}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
