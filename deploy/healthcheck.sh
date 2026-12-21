#!/usr/bin/env bash
set -euo pipefail

# Cron-ready DevFlow healthcheck script (checks /health endpoints, disk, and RAM headroom).
# Suggested crontab (every 5 min):
#   */5 * * * * /opt/devflow/deploy/healthcheck.sh || logger -t devflow-health "DEGRADED"

BASE_URL="${DEVFLOW_BASE_URL:-http://127.0.0.1}"
DISK_WARN_PCT="${DISK_WARN_PCT:-85}"
MEM_MIN_AVAIL_MB="${MEM_MIN_AVAIL_MB:-128}"
FAILED=0

check_url() {
  local name="$1"
  local url="$2"
  if curl -fsS --max-time 5 "${url}" >/dev/null; then
    echo "[OK] ${name}: ${url}"
  else
    echo "[FAIL] ${name}: ${url}" >&2
    FAILED=1
  fi
}

check_url "worker" "${BASE_URL}/api/worker/health"
check_url "mcp-server" "${BASE_URL}/api/mcp/health"

DISK_USED_PCT="$(df -P / | awk 'NR==2 { gsub(/%/, "", $5); print $5 }')"
if [ "${DISK_USED_PCT}" -ge "${DISK_WARN_PCT}" ]; then
  echo "[WARN] Root disk usage ${DISK_USED_PCT}% >= ${DISK_WARN_PCT}%" >&2
  FAILED=1
else
  echo "[OK] Root disk usage: ${DISK_USED_PCT}%"
fi

if [ -r /proc/meminfo ]; then
  MEM_AVAIL_KB="$(awk '/MemAvailable:/ { print $2 }' /proc/meminfo)"
  MEM_AVAIL_MB="$((MEM_AVAIL_KB / 1024))"
  if [ "${MEM_AVAIL_MB}" -lt "${MEM_MIN_AVAIL_MB}" ]; then
    echo "[WARN] Available RAM ${MEM_AVAIL_MB}MB < ${MEM_MIN_AVAIL_MB}MB" >&2
    FAILED=1
  else
    echo "[OK] Available RAM: ${MEM_AVAIL_MB}MB"
  fi
fi

exit "${FAILED}"
