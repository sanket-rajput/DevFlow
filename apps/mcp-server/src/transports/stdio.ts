import { serveStdio } from '@modelcontextprotocol/server/stdio';
import type { DevFlowRepository } from '@devflow/shared';
import { resolveByokCredentials } from '../byok.js';
import type { McpServerConfig } from '../config.js';
import { createDevFlowMcpServer } from '../server.js';
import type { QueryEmbedder } from '../tools/handlers.js';

export function startStdioMcpServer(params: {
  config: McpServerConfig;
  repo: DevFlowRepository;
  embedder: QueryEmbedder;
}) {
  const { config, repo, embedder } = params;
  const byok = resolveByokCredentials({ config });
  return serveStdio(() =>
    createDevFlowMcpServer({
      repo,
      embedder,
      scope: config.defaultScope,
      defaultMinScore: config.ragMinSimilarity,
      defaultTopK: config.ragTopK,
      maxContextChars: config.maxContextChars,
      byok,
    }),
  );
}
