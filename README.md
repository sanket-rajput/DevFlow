# DevFlow — Jira-to-AI Context, RAG & Progressive Graph-Reveal Memory MCP Platform

> Give an AI coding agent only a Jira issue key (e.g., `KAN-5`), and DevFlow returns a sanitized, dependency-aware requirement contract over **MCP v2**, gates coding on ticket readiness (`READY` | `BLOCKED` | `AMBIGUOUS`), answers follow-ups strictly from ACL-filtered **`pgvector`** chunks (`INSUFFICIENT_JIRA_CONTEXT` when below threshold), and retains cross-session engineering decisions via **progressive graph-reveal memory**.

**Live Deployment:** `https://devflow.project7.me` (AWS EC2 Ubuntu + Docker Compose + Caddy Let's Encrypt HTTPS + self-hosted `pgvector/pgvector:pg16`)

---

## Why DevFlow?

- **No raw Jira firehose:** Agents never call Jira directly. `apps/worker` sanitizes ADF → Markdown, strips prompt-injection directives, wraps untrusted text in `<untrusted_jira_text>`, and hashes content for incremental sync.
- **BYOK-First MCP Security:** Remote `/mcp` runs in `BYOK_STRICT_MODE=true` — every caller supplies their own `X-Jira-Base-Url`, `X-Jira-Email`, and `X-Jira-Api-Token` headers. Raw Jira tokens are **never** stored in Postgres or logged.
- **Strict Grounding (Zero Hallucinations):** `query_jira_rag` applies project, ACL group, and cosine similarity (`>= 0.45`) filters _before_ `LIMIT`, returning explicit `INSUFFICIENT_JIRA_CONTEXT` whenever evidence is missing or outside caller ACL scope.
- **Progressive Graph-Reveal Memory:** `reveal_seed` exposes a compact `FrontierSummary` first, then `expand_neighbors` performs bounded 1-hop/2-hop ACL-safe traversal across `issue_links` and `memory_edges` (including cross-team `TOUCHES_FILE` pivot protection).
- **Zero-Cost Lightweight Stack:** TypeScript monorepo, Node.js 20+, PostgreSQL 16 + `pgvector`, React 19 + Vite + Meta Astryx v0.7.31, Caddy auto-TLS (~140 MiB total RAM on EC2).

---

## Backend Data Flow

```mermaid
flowchart LR
  subgraph Jira["Jira Cloud"]
    JAPI["REST v3 /search/jql & /issue"]
    JWH["Webhooks (X-Hub-Signature)"]
  end

  subgraph Edge["Caddy Auto-TLS (Ports 80 / 443)"]
    CAD["Let's Encrypt HTTPS + HTTP/3\nHSTS · Security Headers"]
  end

  subgraph Worker["apps/worker (:3002)"]
    HMAC["Raw-Body HMAC-SHA256\n+ Replay Dedup"]
    POLL["Incremental Poller\n(60s, overlap-guarded)"]
    SAN["ADF -> Markdown Sanitizer\nPrompt-Injection Guard\n<untrusted_jira_text>"]
    CHK["Section-Aware Chunker\n+ Hash Diff Cache"]
    EMB["Embedder Interface\n(384-dim Normalized)"]
    WB["Opt-in Write-Back Gate\n(ENABLE_JIRA_WRITEBACK=false)"]
  end

  subgraph DB["PostgreSQL 16 + pgvector (:5432)"]
    CORE[("projects · issues · issue_links\nsync_events")]
    VEC[("jira_chunks\nvector(384) HNSW cosine\nGIN acl_groups")]
    MEM[("memory_nodes · memory_edges\nACTIVE | STALE_REVIEW | SUPERSEDED")]
    RPC["ACL-First SQL RPCs\nmatch_jira_chunks()\nexpand_graph_neighbors()"]
  end

  subgraph MCP["apps/mcp-server (:3001)"]
    BYOK["BYOK Header Guard\n& Non-PII tenant:<hash>"]
    TOOLS["MCP v2 Tools\nconnect_jira_check · reveal_seed\nverify_ticket_readiness · list_blockers\nexpand_neighbors · query_jira_rag\nrecord_agent_memory"]
    RL["Sliding-Window Rate Limiter\n+ Bearer Auth + Redacted Logs"]
  end

  subgraph Clients["Consumers"]
    IDE["AI IDE Agents\n(VS Code · Cursor · Claude Code)"]
    WEB["apps/web (:8080)\nReact 19 + Astryx Dashboard"]
  end

  JWH --> CAD
  CAD -->|"/webhooks/jira"| HMAC
  POLL -->|"Retry-After backoff"| JAPI
  HMAC --> SAN
  POLL --> SAN
  SAN --> CHK
  CHK -->|"Unchanged hash skipped"| EMB
  EMB --> VEC
  SAN --> CORE
  SAN -->|"content_hash drift -> STALE_REVIEW"| MEM

  IDE -->|"HTTPS /mcp + BYOK headers"| CAD
  CAD -->|"/mcp*"| RL --> BYOK --> TOOLS
  TOOLS --> RPC
  RPC --> CORE
  RPC --> VEC
  RPC --> MEM

  WEB --> CAD
  CAD -->|"/api/worker/*"| Worker
  CAD -->|"/api/mcp/*"| MCP
  WB -.->|"Human-approved only"| JAPI
```

---

## End-to-End User & Agent Flow

```mermaid
flowchart TD
  Start["Developer gives AI agent\na Jira key (e.g., KAN-5)"] --> Check{"BYOK headers\nattached?"}

  Check -- "No (missing X-Jira-*)" --> Denied["HTTP 401 BYOK_CREDENTIALS_REQUIRED\nActionable onboarding prompt"]
  Denied --> Config["User configures\nX-Jira-Base-Url · X-Jira-Email · X-Jira-Api-Token"]
  Config --> Check

  Check -- "Yes" --> Ping["connect_jira_check()\nReturns non-PII tenant:<hash>"]
  Ping --> Seed["reveal_seed(KAN-5)\nTicketContract + FrontierSummary"]
  Seed --> Gate{"verify_ticket_readiness(KAN-5)"}

  Gate -- "BLOCKED (open is_blocked_by)" --> StopB["Pause coding\nList blockers via list_blockers()"]
  Gate -- "AMBIGUOUS (missing AC/fields)" --> StopA["Pause coding\nReturn clarification checklist"]
  Gate -- "READY" --> Code["Implement feature\nwith sanitized contract"]

  Code --> Q{"Follow-up question?\nquery_jira_rag(question)"}
  Q -- "score >= 0.45 & ACL OK" --> Cite["Return grounded chunks\n[KAN-5 | section | YYYY-MM-DD]"]
  Q -- "< 0.45 or ACL denied" --> Abstain["INSUFFICIENT_JIRA_CONTEXT\nAgent must NOT guess"]

  Code --> Expand["Optional: expand_neighbors(id, depth <= 2)\nRespects TOUCHES_FILE ACL guard"]
  Code --> Mem["record_agent_memory(agent_verified)\nLinks DECIDED_IN / TOUCHES_FILE / SUPERSEDES"]
  Mem --> Watch["Later Jira edit changes content_hash\nWorker flips ACTIVE edges -> STALE_REVIEW"]
  Watch --> Review["Human audits in Web Dashboard\nMemory Review Queue"]
```

---

## MCP Tools Reference

| Tool                      | Purpose                                                        | Key Guardrails                                                                  |
| :------------------------ | :------------------------------------------------------------- | :------------------------------------------------------------------------------ |
| `connect_jira_check`      | Verifies BYOK credentials and reports non-PII `tenant:<hash>`  | Never returns raw URL, email, or API token                                      |
| `reveal_seed`             | Returns sanitized `TicketContract` + compact `FrontierSummary` | ACL-filtered; wraps untrusted Jira text                                         |
| `verify_ticket_readiness` | Classifies issue as `READY`, `BLOCKED`, or `AMBIGUOUS`         | Returns open blockers & clarification checklist                                 |
| `list_blockers`           | Resolves `is_blocked_by` dependencies and statuses             | Hides cross-team blocker details outside ACL                                    |
| `expand_neighbors`        | Traverses `issue_links` and `memory_edges`                     | Depth capped at `2`; blocks `TOUCHES_FILE` cross-team pivots                    |
| `query_jira_rag`          | Vector similarity search over `jira_chunks`                    | Filters ACL & threshold _before_ `LIMIT`; returns `INSUFFICIENT_JIRA_CONTEXT`   |
| `record_agent_memory`     | Stores `DECISION`, `FIX`, `GOTCHA`, or `ARCHITECTURE_NOTE`     | Forces `source_tier="agent_verified"`; rejects superseding `jira_authoritative` |

---

## Step-by-Step Usage Guide

### 1. Connect Your IDE to the Live BYOK MCP Server

Add this to your MCP client config (**VS Code**, **Cursor**, **Claude Code**, or **OpenCode**), replacing the placeholder values with your own Jira Cloud credentials and gateway token:

```json
{
  "mcpServers": {
    "devflow": {
      "url": "https://devflow.project7.me/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_MCP_BEARER_TOKEN>",
        "X-Jira-Base-Url": "https://<your-site>.atlassian.net",
        "X-Jira-Email": "<your-jira-email>",
        "X-Jira-Api-Token": "<your-jira-api-token>"
      }
    }
  }
}
```

> **BYOK Onboarding Rule:** In `BYOK_STRICT_MODE=true`, calling `/mcp` without `X-Jira-Base-Url`, `X-Jira-Email`, and `X-Jira-Api-Token` returns HTTP `401 BYOK_CREDENTIALS_REQUIRED` with setup instructions.

First prompt to try in your IDE:

1. _"Call `connect_jira_check` to confirm my Jira connection."_
2. _"Call `reveal_seed` and `verify_ticket_readiness` on `KAN-5`."_
3. _"Ask `query_jira_rag` how `KAN-5` handles rate limiting and HTTP 429."_
4. _"Test `reveal_seed` on `KAN-9` (security-scoped) to verify ACL isolation."_

### 2. Run Locally Over `stdio` (Lightweight, Zero Docker Required)

```powershell
# Install and build once
npm ci
npm run build

# Start MCP over stdio in offline in-memory mode
$env:MCP_TRANSPORT="stdio"
$env:USE_IN_MEMORY_DB="true"
$env:ALLOWED_PROJECTS="KAN"
node apps/mcp-server/dist/index.js
```

### 3. Open the Web Telemetry Dashboard

- **Production:** https://devflow.project7.me/
- **Local dev:** `npm run dev --workspace=@devflow/web` → `http://localhost:5173/`

Pages included:

- **Overview:** live sync lag, indexed issue/chunk counts, memory freshness bar, recent webhook/sync events.
- **Contract Inspector:** lookup any `issue_key` (`KAN-5`, `DEV-142`, `DEV-143`, `DEV-144`), inspect `content_hash`, readiness gate, `missing_fields`, and 1-hop frontier.
- **RAG Citation Lab:** run grounded queries, adjust `min_score` threshold, inspect wrapped chunks and citations, test `INSUFFICIENT_JIRA_CONTEXT` abstention.
- **Memory Review:** audit `ACTIVE` / `STALE_REVIEW` / `SUPERSEDED` edges, `SUPERSEDES` chains, and local write-back approval proposals.

### 4. Development & Verification Commands

```bash
npm run build          # Builds shared -> mcp-server -> worker -> web
npm run typecheck      # Strict TypeScript across all 4 workspaces
npm test               # 50 Vitest unit, ACL, BYOK, & 18-case RAG eval tests
npm run lint           # ESLint (zero `any` enforced)
npm run format:check   # Prettier check
```

### 5. Deploy & Operate on AWS EC2

See [deploy/README.md](deploy/README.md) for full EC2 setup, Security Group rules (`22`, `80`, `443` only), 2 GB swap, Supabase Free cutover, and self-hosted `pgvector/pgvector:pg16` instructions.

```bash
# Start full stack with self-hosted pgvector
docker compose --env-file /opt/devflow/.env -f deploy/docker-compose.yml --profile self-hosted-db up -d --build

# Trigger manual incremental backfill
curl -fsS -X POST https://devflow.project7.me/sync/backfill \
  -H "Authorization: Bearer $BACKFILL_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"project_key":"KAN"}'

# Health & backup checks
curl -fsS https://devflow.project7.me/mcp/health
curl -fsS https://devflow.project7.me/api/worker/health
ls -lh /opt/devflow/backups/
```

---

## Security Invariants

1. **Pre-LIMIT ACL Enforcement:** `match_jira_chunks()` filters `project_key = ANY(allowed_projects)`, `acl_groups && allowed_groups`, and cosine score `>= match_threshold` **before** `LIMIT`.
2. **`TOUCHES_FILE` Cross-Team Pivot Guard:** `expand_graph_neighbors()` allows un-indexed `file_ref` leaves only on forward `TOUCHES_FILE` edges that do not correspond to an existing `issues` or `memory_nodes` row.
3. **Zero Raw Secrets in DB/Logs:** Structured JSON logger automatically redacts `Authorization`, `Bearer`, `token`, `secret`, `signature`, `api_key`, and `x-jira-email`.
4. **Prompt-Injection Defense:** ADF/HTML sanitizer strips `<script>`, zero-width/control chars, and common override directives (`ignore previous instructions`, `<|im_start|>`, etc.), wrapping Jira text in `<untrusted_jira_text>`. Wrapper tags are stripped prior to embedding so short summaries keep full cosine recall.
5. **Opt-In Write-Back:** `ENABLE_JIRA_WRITEBACK=false` by default; `addComment` and dynamic `transitionIssue` require explicit human approval and `BACKFILL_ADMIN_TOKEN`.

---

## Repository Structure

```text
Devflow/
├── packages/shared/       # Zod schemas, SHA-256/ACL/citation/logger utils, fixtures, DB adapters
├── apps/worker/           # Jira REST v3 client, HMAC webhooks, 60s poller, ADF sanitizer, chunker, HTTP API
├── apps/mcp-server/       # MCP v2 server (stdio + Streamable HTTP), BYOK guard, 7 tools, rate limiter
├── apps/web/              # React 19 + Vite + Astryx v0.7.31 dark-mode telemetry dashboard
├── db/migrations/         # Idempotent SQL migrations 001–004 (pgvector HNSW + ACL RPCs)
├── deploy/                # Multi-stage Dockerfiles, Compose, Caddyfile, EC2 bootstrap, backup & health scripts
└── evals/                 # 18-case RAG grounding & abstention evaluation dataset
```
