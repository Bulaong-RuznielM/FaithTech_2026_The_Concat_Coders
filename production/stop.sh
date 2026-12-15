#!/usr/bin/env bash
# Stop the production server started by setup.sh (native mode), or the
# Docker Compose stack when it is running.
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$ROOT/production/prod.pid" ]; then
  kill "$(cat "$ROOT/production/prod.pid")" 2>/dev/null || true
  rm -f "$ROOT/production/prod.pid"
  echo "Stopped native production server."
fi
if command -v docker >/dev/null 2>&1; then
  (cd "$ROOT/church-admin" && docker compose down >/dev/null 2>&1) || true
  echo "Stopped Docker Compose production stack (data volume kept)."
fi
