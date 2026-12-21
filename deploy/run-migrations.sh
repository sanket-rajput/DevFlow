#!/usr/bin/env bash
set -euo pipefail

# Repeatable, idempotent SQL migration runner for DevFlow (001 -> 004).
# Usage:
#   DATABASE_URL="postgresql://..." ./deploy/run-migrations.sh
#   ./deploy/run-migrations.sh  (auto-sources ./.env if present)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
MIGRATIONS_DIR="${ROOT_DIR}/db/migrations"

if [ -z "${DATABASE_URL:-}" ] && [ -f "${ROOT_DIR}/.env" ]; then
  # shellcheck disable=SC1091
  set -a && source "${ROOT_DIR}/.env" && set +a
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "ERROR: psql client not found. Install postgresql-client." >&2
  exit 1
fi

for file in "${MIGRATIONS_DIR}"/[0-9][0-9][0-9]_*.sql; do
  echo "Applying migration: $(basename "${file}")"
  psql "${DATABASE_URL}" --set ON_ERROR_STOP=1 --file "${file}"
done

echo "All DevFlow migrations applied successfully."
