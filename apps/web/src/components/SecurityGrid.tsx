const SECURITY_ITEMS = [
  {
    index: '01',
    title: 'OAuth 2.1 and PKCE S256',
    desc: 'RFC 9728 protected resource discovery, CIMD and DCR, one time authorization codes, and rotating refresh tokens bound to the canonical MCP audience.',
  },
  {
    index: '02',
    title: 'AES-256-GCM vault',
    desc: 'Jira credentials stay encrypted at rest with fresh 96 bit IVs and auth tags. Raw tokens never appear in JWTs, logs, or tool responses.',
  },
  {
    index: '03',
    title: 'Injection shield',
    desc: 'Atlassian Document Format converts to plain Markdown, override instructions are stripped, and untrusted ticket text stays wrapped in <untrusted_jira_text>.',
  },
  {
    index: '04',
    title: 'Grounded abstention',
    desc: 'Project ACLs and similarity thresholds run before LIMIT in pgvector. DevFlow returns INSUFFICIENT_JIRA_CONTEXT instead of guessing missing specs.',
  },
] as const;

export function SecurityGrid() {
  return (
    <section id="security" className="section">
      <div className="container">
        <div className="section-header">
          <span className="section-kicker">03 / Security Model</span>
          <div className="section-heading-group">
            <h2 className="section-title">Enforced on the server, not in the prompt</h2>
            <p className="section-desc">
              Webhook HMAC checks, encrypted credential storage, and vector ACL filtering run inside
              DevFlow before any ticket context reaches your agent.
            </p>
          </div>
        </div>

        <div className="security-ledger">
          {SECURITY_ITEMS.map((item) => (
            <article key={item.index} className="security-cell">
              <span className="security-index">{item.index}</span>
              <h3 className="security-title">{item.title}</h3>
              <p className="security-desc">{item.desc}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
