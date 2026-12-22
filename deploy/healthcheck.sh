#!/usr/bin/env bash
set -euo pipefail

# Cron-ready DevFlow healthcheck script (checks /health endpoints, disk, RAM, and swap).
# Suggested crontab (every 5 min): see deploy/cron.example

BASE_URL="${DEVFLOW_BASE_URL:-https://devflow.project7.me}"
DISK_WARN_PCT="${DISK_WARN_PCT:-80}"
MEM_MIN_AVAIL_MB="${MEM_MIN_AVAIL_MB:-128}"
SWAP_WARN_PCT="${SWAP_WARN_PCT:-80}"
FAILED=0

check_url() {
  local name="$1"
  local url="$2"
  if curl -fsS --max-time 6 "${url}" >/dev/null; then
    echo "[OK] ${name}: ${url}"
  else
    echo "[FAIL] ${name}: ${url}" >&2
    FAILED=1
  fi
}

check_url "mcp-server" "${BASE_URL}/mcp/health"
check_url "worker" "${BASE_URL}/api/worker/health"

DISK_USED_PCT="$(df -P / | awk 'NR==2 { gsub(/%/, "", $5); print $5 }')"
if [ "${DISK_USED_PCT}" -gt "${DISK_WARN_PCT}" ]; then
  echo "[WARN] Root disk usage ${DISK_USED_PCT}% > ${DISK_WARN_PCT}%" >&2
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

  SWAP_TOTAL_KB="$(awk '/SwapTotal:/ { print $2 }' /proc/meminfo)"
  SWAP_FREE_KB="$(awk '/SwapFree:/ { print $2 }' /proc/meminfo)"
  if [ "${SWAP_TOTAL_KB}" -gt 0 ]; then
    SWAP_USED_PCT="$(((SWAP_TOTAL_KB - SWAP_FREE_KB) * 100 / SWAP_TOTAL_KB))"
    if [ "${SWAP_USED_PCT}" -gt "${SWAP_WARN_PCT}" ]; then
      echo "[WARN] Swap usage ${SWAP_USED_PCT}% > ${SWAP_WARN_PCT}%" >&2
      FAILED=1
    else
      echo "[OK] Swap usage: ${SWAP_USED_PCT}%"
    fi
  fi
fi

exit "${FAILED}"
