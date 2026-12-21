# DevFlow EC2 Deployment Guide

Lightweight, auto-HTTPS deployment on **AWS EC2 (Ubuntu 22.04/24.04)** using Docker Compose, Caddy, and either **Supabase Free (`pgvector`)** or optional self-hosted `pgvector/pgvector:pg16`.

## 1. AWS EC2 Security Group Rules

Only expose the following inbound ports:

| Port  | Protocol | Source                | Purpose                                        |
| :---- | :------- | :-------------------- | :--------------------------------------------- |
| `22`  | TCP      | Your admin IP (`/32`) | SSH administration                             |
| `80`  | TCP      | `0.0.0.0/0`           | HTTP → HTTPS redirect & ACME HTTP-01 challenge |
| `443` | TCP/UDP  | `0.0.0.0/0`           | HTTPS (TLS) & HTTP/3 via Caddy                 |

Keep `3001` (`mcp-server`), `3002` (`worker`), `8080` (`web`), and `5432` (`postgres`) **internal to the Docker network only**.

## 2. Bootstrap EC2 (Swap, Docker, UFW)

```bash
git clone <your-repo-url> /opt/devflow
cd /opt/devflow
chmod +x deploy/*.sh
./deploy/ec2-bootstrap.sh
```

`ec2-bootstrap.sh` provisions a **2 GB swapfile** (critical on `t3.micro` / `t3.small` instances when running optional CPU embeddings), installs Docker Engine + Compose, enables UFW (`OpenSSH`, `80`, `443`), and restricts `.env` to `chmod 600`.

## 3. Environment Configuration

```bash
cp .env.example .env
# Edit .env with real secrets (never commit .env)
chmod 600 .env
```

Required production additions:

- `DEVFLOW_DOMAIN=devflow.example.com` (DNS `A` record pointing to EC2 Elastic IP)
- `USE_IN_MEMORY_DB=false`
- `DATABASE_URL=postgresql://...` (Supabase pooler/direct URL or `postgresql://postgres:<pw>@postgres:5432/devflow`)
- `MCP_TRANSPORT=http`
- `MCP_BEARER_TOKEN=<strong-random-token>` (or `MCP_AUTH_SCOPES_JSON` for per-team ACL tokens)
- `JIRA_WEBHOOK_SECRET=<strong-random-hmac-secret>`
- `BACKFILL_ADMIN_TOKEN=<strong-random-token>`

> **Note:** Both `JIRA_BASE_URL` and `JIRA_SITE_URL` are supported by the config loaders (`JIRA_BASE_URL ?? JIRA_SITE_URL`).

## 4. Database Migrations & Supabase Free Cutover

Apply idempotent migrations `001`–`004` against Supabase Free or self-hosted Postgres:

```bash
./deploy/run-migrations.sh
```

**Supabase Free keep-alive notes:**

- Free-tier Supabase projects pause after 7 days of inactivity; regular Jira webhook writes or the 5-minute `/health` / cron sync keep the project active.
- Ensure the `vector` and `pgcrypto` extensions are enabled in Supabase SQL Editor (`001_extensions_and_core_tables.sql` runs `CREATE EXTENSION IF NOT EXISTS` automatically).
- Use the **Session pooler** or **Direct connection** string for `psql` migrations; avoid PgBouncer transaction mode for DDL migrations.

## 5. Start Services

**With Supabase Free (recommended lowest RAM):**

```bash
docker compose -f deploy/docker-compose.yml up -d --build
```

**With optional self-hosted `pgvector/pgvector:pg16`:**

```bash
docker compose -f deploy/docker-compose.yml --profile self-hosted-db up -d --build
# Then run migrations against the internal container:
docker exec -i devflow-postgres psql -U postgres -d devflow < db/migrations/001_extensions_and_core_tables.sql
docker exec -i devflow-postgres psql -U postgres -d devflow < db/migrations/002_pgvector_chunks.sql
docker exec -i devflow-postgres psql -U postgres -d devflow < db/migrations/003_graph_reveal_memory.sql
docker exec -i devflow-postgres psql -U postgres -d devflow < db/migrations/004_acl_rpc_functions.sql
```

## 6. Backups & Monitoring (Cron)

```bash
crontab -e
# Healthcheck every 5 minutes
*/5 * * * * DEVFLOW_BASE_URL=https://devflow.example.com /opt/devflow/deploy/healthcheck.sh || logger -t devflow-health "DEGRADED"
# Daily backup at 03:15 UTC (self-hosted Postgres or DATABASE_URL)
15 3 * * * /opt/devflow/deploy/backup-pg.sh >> /var/log/devflow-backup.log 2>&1
```

## 7. Crash-Recovery Drill

Verify automatic container recovery (`restart: unless-stopped`):

```bash
docker kill devflow-mcp-server
sleep 5
docker ps --filter name=devflow-mcp-server
curl -fsS https://devflow.example.com/api/mcp/health
```

## 8. Pre-Launch Security Checklist

- [ ] `.env` permissions are `600` and excluded from git & Docker build context (`.dockerignore`).
- [ ] `MCP_BEARER_TOKEN` or `MCP_AUTH_SCOPES_JSON` is set (no unauthenticated `/mcp`).
- [ ] `JIRA_WEBHOOK_SECRET` and `BACKFILL_ADMIN_TOKEN` are strong random values (>= 32 bytes).
- [ ] EC2 Security Group allows only `22` (admin IP), `80`, `443`.
- [ ] `Authorization`, `JIRA_API_TOKEN`, and `JIRA_WEBHOOK_SECRET` are redacted in structured JSON logs.
- [ ] Cross-team ACL isolation tests pass (`TOUCHES_FILE` reverse-traversal leak guard verified).
- [ ] `INSUFFICIENT_JIRA_CONTEXT` abstention verified via `evals/rag-eval.json`.
- [ ] `docker kill` recovery drill passed and backups verified.
