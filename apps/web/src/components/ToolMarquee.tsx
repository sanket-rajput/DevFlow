const MCP_TOOLS: readonly { name: string; role: string }[] = [
  { name: 'connect_jira_check', role: 'tenant & auth check' },
  { name: 'reveal_seed', role: '1 hop contract' },
  { name: 'verify_ticket_readiness', role: 'gate verdict' },
  { name: 'list_blockers', role: 'dependency check' },
  { name: 'expand_neighbors', role: 'graph reveal' },
  { name: 'query_jira_rag', role: 'cited pgvector' },
  { name: 'record_agent_memory', role: 'cross session notes' },
];

export function ToolMarquee() {
  const repeated = [...MCP_TOOLS, ...MCP_TOOLS];
  return (
    <div className="marquee-band" aria-label="Exposed DevFlow MCP tools">
      <div className="marquee-track">
        {repeated.map((tool, idx) => (
          <span
            key={`${tool.name}-${idx}`}
            className="marquee-item"
            aria-hidden={idx >= MCP_TOOLS.length}
          >
            <span className="marquee-sep" aria-hidden="true" />
            <span>{tool.name}</span>
            <span className="marquee-role">{tool.role}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
