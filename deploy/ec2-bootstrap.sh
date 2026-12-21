#!/usr/bin/env bash
set -euo pipefail

# DevFlow EC2 Ubuntu Bootstrap Script
# Configures 2 GB swap, Docker Engine, firewall hardening (22/80/443 only), and .env perms.

SWAP_SIZE_GB="${SWAP_SIZE_GB:-2}"
REPO_DIR="${REPO_DIR:-$(pwd)}"

echo "[1/5] Updating packages and installing prerequisites..."
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg ufw jq postgresql-client

if ! swapon --show | grep -q '/swapfile'; then
  echo "[2/5] Creating ${SWAP_SIZE_GB}G swapfile for low-RAM stability..."
  sudo fallocate -l "${SWAP_SIZE_GB}G" /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
else
  echo "[2/5] Swapfile already active."
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "[3/5] Installing Docker Engine & Compose plugin..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
else
  echo "[3/5] Docker already installed."
fi

echo "[4/5] Hardening UFW firewall (SSH, HTTP, HTTPS only)..."
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw --force enable

if [ -f "${REPO_DIR}/.env" ]; then
  echo "[5/5] Restricting .env permissions to 600..."
  chmod 600 "${REPO_DIR}/.env"
else
  echo "[5/5] No .env found in ${REPO_DIR}. Copy .env.example to .env, fill secrets, and run: chmod 600 .env"
fi

echo "Bootstrap complete. Log out/in if Docker group membership was just added."
