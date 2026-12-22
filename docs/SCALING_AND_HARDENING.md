# DevFlow Hardening & Scaling Guide

## 1. Current Single-Node EC2 Architecture (`t3.small`)

- **Caddy edge:** Auto-TLS (Let's Encrypt), HSTS, request body caps (`64KB` on `/oauth/*`, `1MB` on `/mcp*`, `2MB` on `/webhooks/jira*`), and `flush_interval -1` for Streamable HTTP SSE streams.
- **Stateless `mcp-server`:** Strict `iss`, `aud`, `exp`, and `token_use: 'access'` verification on every `/mcp` HTTP method (`POST`, `GET` SSE, etc.). Legacy `MCP_BEARER_TOKEN` callers receive only explicit `LEGACY_BEARER_ALLOWED_SCOPES` (default: `jira:read`).
- **Tiered in-process rate limits:**
  - Baseline `/mcp`: `MCP_RATE_LIMIT_PER_MIN` (`60/min`)
  - SSE / `GET /mcp`: `MCP_SSE_RATE_LIMIT_PER_MIN` (`20/min`) + `MCP_SSE_MAX_CONCURRENT_PER_TENANT` (`4`)
  - Expensive tools (`query_jira_rag`, `reveal_seed`, `expand_neighbors`): `MCP_EXPENSIVE_TOOL_RATE_LIMIT_PER_MIN` (`20/min`) + `MCP_EXPENSIVE_TOOL_MAX_CONCURRENCY` (`4`)
  - OAuth endpoints: independent per-IP limiters on `/oauth/register`, `/oauth/authorize`, and `/oauth/token` with jittered `Retry-After`
- **Bounded graph & RAG responses:** `expand_neighbors` enforces `max_depth <= 2`, `MCP_MAX_NEIGHBOR_NODES` (`50`), and character budgets with explicit `truncated` and `total_available` flags. `query_jira_rag` citations include `stale_memory_count`, `last_synced_at`, and `data_boundary: 'untrusted_jira_data'`.
- **Worker backpressure:** `WebhookCoalescer` collapses bursts per `issue_key` (keeping newest payload), limits concurrency, retries with exponential backoff, and emits dead letters (persisted schema in `006_security_hardening.sql`).

## 2. Zero-Downtime AES-256-GCM Key Rotation Runbook

1. Apply migration `db/migrations/006_security_hardening.sql` (adds `jira_connections.key_version`).
2. Generate a new 32-byte key (`openssl rand -hex 32`).
3. Update `.env`:
   - `CREDENTIAL_ENCRYPTION_PREVIOUS_KEY=<old key>`
   - `CREDENTIAL_ENCRYPTION_PREVIOUS_KEY_VERSION=v1`
   - `CREDENTIAL_ENCRYPTION_KEY=<new key>`
   - `CREDENTIAL_ENCRYPTION_KEY_VERSION=v2`
4. Restart `mcp-server`. Active tenants decrypt seamlessly via keyring fallback while new writes encrypt under `v2`.
5. Run dry-run audit:
   `docker exec devflow-mcp-server node dist/scripts/rotate-keys.js --dry-run --batch-size=100`
6. Apply batched re-encryption:
   `docker exec devflow-mcp-server node dist/scripts/rotate-keys.js --apply --batch-size=100`
7. Confirm zero remaining `v1` rows, then remove `CREDENTIAL_ENCRYPTION_PREVIOUS_KEY`.

## 3. Host-Side Prompt-Injection Boundary

- DevFlow sanitizes ADF/HTML, redacts known override directives, escapes embedded `<untrusted_jira_text>` tags, and attaches `data_boundary: 'untrusted_jira_data'` / `raw_quote_delimited: true` separating raw ticket quotes from computed summaries (`frontier`, readiness status).
- **Host responsibility:** DevFlow cannot control how an external host client (Claude, ChatGPT, Cursor, VS Code, or custom harness) constructs its prompt. Host harnesses must keep MCP tool results strictly in the **tool/untrusted-data role**, never splice them into system instructions, and gate shell/write actions on human approval.

## 4. Horizontal Multi-Node Scale Path

When traffic outgrows a single EC2 node, no tool or route logic needs rewriting:

1. **Database & vectors:** Point `DATABASE_URL` at managed `pgvector` (Supabase Pro or AWS RDS Postgres 16 with `pgvector` + read replicas).
2. **Distributed rate limits:** Implement the `RateLimitStore` interface (`apps/mcp-server/src/transports/rateLimiter.ts`) backed by Redis / ElastiCache Lua sliding-window scripts.
3. **Stateless replicas:** Scale `mcp-server` horizontally behind an ALB / Caddy upstream pool (already stateless with `sessionIdGenerator: undefined`).
4. **Edge WAF / rate limiting:** For DDoS protection, place Cloudflare or AWS WAF in front of Caddy (or build Caddy with `caddy-ratelimit`).
5. **Embeddings:** Keep `Embedder` behind its interface so `TransformersEmbedder` can move to a dedicated CPU/GPU inference service.

## 5. `TransformersEmbedder` (`Xenova/all-MiniLM-L6-v2`) Rollout & Rollback on EC2

**Measured EC2 headroom (`t3.small`, 2026-12-23):**

- Total RAM: `1.9 GiB` (`1.2 GiB` available, `653 MiB` used across OS + containers)
- Swap: `2.0 GiB` total (`46 MiB` used, `2.0 GiB` free)
- Disk: `28G` total (`21G` free, `27%` used)
- Current container footprint: `~102 MiB` total (`postgres` `31 MiB`, `mcp-server` `30 MiB`, `worker` `19 MiB`, `caddy` `12 MiB`, `web` `11 MiB`)

**OOM protection in `deploy/docker-compose.yml`:**

- `worker`: `mem_limit: 768m`, `memswap_limit: 1280m`, `oom_score_adj: 500` (absorbs ONNX peak memory and is killed first under extreme pressure)
- `mcp-server`: `oom_score_adj: -200` (protected ahead of `worker`)
- `postgres`: `oom_score_adj: -500` (highest protection against OOM kills)

**Vector-space parity requirement before enabling `USE_DETERMINISTIC_EMBEDDER=false`:**

- `apps/mcp-server/src/index.ts` currently queries with `LocalHashQueryEmbedder` (`deterministic-hash-384`).
- Switching `worker` alone to `Xenova/all-MiniLM-L6-v2` will mix incompatible vector spaces in `jira_chunks` and degrade `query_jira_rag` cosine scores.
- Only flip `USE_DETERMINISTIC_EMBEDDER=false` after wiring `TransformersEmbedder` into `mcp-server` as well and running a full `POST /sync/backfill` re-embed.

**Rollback command:**

1. Set `USE_DETERMINISTIC_EMBEDDER=true` in `/opt/devflow/.env`.
2. Run `docker compose --env-file /opt/devflow/.env -f deploy/docker-compose.yml --profile self-hosted-db up -d worker`.
3. Re-run `POST /sync/backfill` if any semantic vectors were written during the trial.
