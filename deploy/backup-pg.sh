#!/usr/bin/env bash
set -euo pipefail

# Daily pg_dump backup script with 7-day retention pruning (for self-hosted pgvector).
# Suggested crontab (03:15 UTC daily): see deploy/cron.example

BACKUP_DIR="${BACKUP_DIR:-/opt/devflow/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
CONTAINER_NAME="${POSTGRES_CONTAINER:-devflow-postgres}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-devflow}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/devflow_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

if [ -n "${DATABASE_URL:-}" ]; then
  echo "[${TIMESTAMP}] Running pg_dump via DATABASE_URL..."
  pg_dump "${DATABASE_URL}" | gzip > "${OUT_FILE}"
else
  echo "[${TIMESTAMP}] Running pg_dump inside container ${CONTAINER_NAME}..."
  docker exec "${CONTAINER_NAME}" pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" | gzip > "${OUT_FILE}"
fi

chmod 600 "${OUT_FILE}"
if [ ! -s "${OUT_FILE}" ]; then
  echo "[${TIMESTAMP}] ERROR: Backup file is empty: ${OUT_FILE}" >&2
  exit 1
fi

echo "[${TIMESTAMP}] Backup written: ${OUT_FILE} ($(du -h "${OUT_FILE}" | cut -f1))"

find "${BACKUP_DIR}" -name 'devflow_*.sql.gz' -type f -mtime +"${RETENTION_DAYS}" -delete
echo "[${TIMESTAMP}] Pruned backups older than ${RETENTION_DAYS} days."
