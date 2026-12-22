# DevFlow CI/CD and Operations Runbook

## 1. GitHub Actions Workflows

- **CI (`.github/workflows/ci.yml`)**: Runs on every PR and push to `main`. Checks that no `.env`, `.pem`, or `.key` files are tracked, installs via `npm ci`, and runs `format:check`, `lint`, `typecheck`, `build`, offline `npm test` (`InMemoryRepository` + `DeterministicHashEmbedder`), and `docker compose config --quiet`.
- **CD (`.github/workflows/deploy.yml`)**: Runs automatically after `CI` succeeds on `main` (and manually via `workflow_dispatch` with an optional `ref` SHA for rollbacks). Preserves `/opt/devflow/.env` (`chmod 600`) and `/opt/devflow/backups`, applies migrations `001` through `006` idempotently with `ON_ERROR_STOP=1`, rebuilds `mcp-server`, `worker`, and `web`, restarts `devflow-caddy` only when `deploy/Caddyfile` changes, prunes dangling images, and runs live HTTPS smoke checks.

## 2. Required GitHub Repository Secrets

Configure these under **GitHub → Settings → Secrets and variables → Actions**:

| Secret           | Value                                                   |
| ---------------- | ------------------------------------------------------- |
| `EC2_HOST`       | `13.127.103.201`                                        |
| `EC2_USER`       | `ubuntu`                                                |
| `EC2_SSH_KEY`    | Full contents of `Devflow.pem` (never commit this file) |
| `EC2_DEPLOY_DIR` | `/opt/devflow`                                          |

> **EC2 Security Group note:** GitHub-hosted runners connect from dynamic IP ranges. If port `22` is restricted strictly to your personal IP, either trigger deploys manually from a trusted runner or temporarily allow runner SSH access (or switch to AWS SSM Session Manager).

## 3. Manual Rollback (Previous Git SHA)

From GitHub Actions:

1. Open **Actions → Deploy to EC2 → Run workflow**.
2. Enter the previous known-good commit SHA (for example `90abbc1`) in the `ref` input and run.

Because migrations `001`–`006` are additive and idempotent, rolling back app containers to the previous SHA is safe without dropping tables.

## 4. `restart: unless-stopped` Behavior

- Docker automatically restarts crashed containers (OOM, unhandled exceptions, reboot).
- **Important:** A manual `docker stop` or `docker kill` tells Docker the stop was intentional, so `unless-stopped` will **not** auto-restart that container until `docker start <name>` or `docker compose up -d` is run.
- To test crash recovery without changing state permanently, simulate an app crash (`kill -9 1` inside the container) rather than `docker kill`.

## 5. Zero-Downtime AES-256-GCM Key Rotation

1. Confirm migration `006_security_hardening.sql` is applied (`jira_connections.key_version` exists).
2. Generate a new 32-byte key: `openssl rand -hex 32`.
3. Update `/opt/devflow/.env` (`chmod 600`):
   ```env
   CREDENTIAL_ENCRYPTION_PREVIOUS_KEY=<old_key>
   CREDENTIAL_ENCRYPTION_PREVIOUS_KEY_VERSION=v1
   CREDENTIAL_ENCRYPTION_KEY=<new_key>
   CREDENTIAL_ENCRYPTION_KEY_VERSION=v2
   ```
4. Recreate `mcp-server`:
   `docker compose --env-file /opt/devflow/.env -f deploy/docker-compose.yml --profile self-hosted-db up -d mcp-server`
5. Dry-run audit:
   `docker exec devflow-mcp-server node dist/scripts/rotate-keys.js --dry-run --batch-size=100`
6. Apply batched re-encryption:
   `docker exec devflow-mcp-server node dist/scripts/rotate-keys.js --apply --batch-size=100`
7. Once `scanned: 0` on dry-run, remove `CREDENTIAL_ENCRYPTION_PREVIOUS_KEY` and recreate `mcp-server`.

## 6. Log Rotation, Backups & Disk Cleanup

- **Container logs:** Bounded in `deploy/docker-compose.yml` (`json-file`, `max-size: 10m`, `max-file: 3` per container).
- **Postgres backups:** Managed by `deploy/backup-pg.sh` (gzipped into `/opt/devflow/backups`, `chmod 600`, 7-day retention).
- **Cron installation:** Copy entries from `deploy/cron.example` into `crontab -e` on EC2.
- **Disk cleanup:** Inspect with `docker system df` and reclaim unused layers with `docker image prune -f` (never run `docker volume prune` on production volumes).
