# DevFlow — Jira-to-AI Context, RAG & Graph-Reveal Memory MCP Server

> **Goal:** Give an AI coding agent only a Jira issue key (e.g., `DEV-142`), and let DevFlow fetch a sanitized, dependency-aware requirement contract via MCP, gate implementation on ticket readiness, answer follow-ups strictly from indexed Jira data in `pgvector`, and retain cross-session engineering decisions via progressive graph-reveal memory.

---

## 1. Architecture & Free Open-Source Stack

| Layer | Technology (Free / Open-Source) | Why It Fits |
| :--- | :--- | :--- |
| **Monorepo** | Node.js 20+, TypeScript, npm workspaces | Single language across MCP server, worker, and UI |
| **MCP Server** | `@modelcontextprotocol/server` (v2, 2026-07-28 spec) + `zod` | Split server SDK supporting `stdio` (local IDE) & Streamable HTTP (EC2) |
| **Web Dashboard** | React 19+ + Vite + Tailwind CSS + **Meta Astryx** | Typed, agent-ready components with zero styling lock-in and CSS variable themes |
| **UI Quality & Gen** | **Hallmark** (design skill) + **21st-dev Magic MCP** | Anti-AI-slop layout gates/audits + fast React/TypeScript component generation |
| **Database & Vectors** | **Supabase Free (`pgvector`)** *or* self-hosted `pgvector/pgvector:pg16` | One DB for relational tickets, ACLs, vector search, and graph-reveal memory edges |
| **Embeddings** | Local lightweight `all-MiniLM-L6-v2` (384-dim via `@huggingface/transformers` or FastAPI microservice) | Zero per-token API cost; runs on EC2 CPU |
| **Reverse Proxy & TLS** | Caddy (Docker) | Automatic Let's Encrypt HTTPS with minimal RAM (~20 MB) |
| **Observability** | Pino structured JSON logs + Docker healthchecks + Uptime Kuma (optional) | Lightweight log & crash monitoring on EC2 |
| **Deployment** | AWS EC2 (Ubuntu) + Docker Compose | Fits EC2 credits; no managed-service lock-in |

> **Local Dev Note:** Develop `apps/web` and `apps/mcp-server` locally; run Postgres/embeddings on Supabase Free or your EC2 box so your local Intel i3 / 8 GB laptop stays responsive.

---

## 2. Prototyping vs. Production: Atlassian MCP v2

* **Official Atlassian MCP v2** (`https://mcp.atlassian.com/v2/mcp`) is free for standard Jira reads, searches, and updates on Atlassian Cloud (only enriched Rovo/Teamwork Graph calls consume Rovo credits).
* **Use it for quick manual prototyping only:**
  ```bash
  claude mcp add --transport http atlassian [https://mcp.atlassian.com/v2/mcp](https://mcp.atlassian.com/v2/mcp)