#!/usr/bin/env bash
# Pulls the latest code from GitHub and rebuilds the film lab if anything changed.
# Run from cron every few minutes (see pi/README.md).
set -euo pipefail
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

git fetch --quiet origin main
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse origin/main)
[ "$LOCAL" = "$REMOTE" ] && exit 0

echo "$(date -Is) updating $LOCAL -> $REMOTE"
git reset --hard --quiet origin/main      # .env and photos are untracked, so they survive
if git diff --quiet "$LOCAL" "$REMOTE" -- lab/; then
  echo "no film lab changes, nothing to rebuild"
  exit 0
fi
cd lab
docker compose up -d --build
docker image prune -f >/dev/null
echo "$(date -Is) film lab rebuilt"
