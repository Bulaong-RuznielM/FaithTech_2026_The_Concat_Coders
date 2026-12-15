#!/usr/bin/env bash
# One-command production setup (Linux/macOS).
# Generates production/.env (secret) on first run, then starts production
# mode via Docker Compose when Docker is available, otherwise native Node
# with a persistent DB at church-admin/data/production.db.
# Re-running is safe: an already-healthy server is reported, not duplicated.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHURCH="$ROOT/church-admin"
ENV_FILE="$ROOT/production/.env"
PORT="${PORT:-3000}"

gen_secret() {
  if command -v openssl >/dev/null 2>&1; then openssl rand -hex 32;
  else node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"; fi
}

if [ ! -f "$ENV_FILE" ]; then
  {
    echo "SESSION_SECRET=$(gen_secret)"
    echo "APP_ENV=production"
    echo "NODE_ENV=production"
    echo "CHURCH_NAME=Bayanihan Bible Church"
    echo "PORT=$PORT"
  } > "$ENV_FILE"
  echo "Created $ENV_FILE with a generated SESSION_SECRET."
fi

set -a; . "$ENV_FILE"; set +a
export APP_ENV=production NODE_ENV=production
PORT="${PORT:-3000}"; export PORT
if [ "${#SESSION_SECRET}" -lt 32 ]; then
  SESSION_SECRET="$(gen_secret)"; export SESSION_SECRET
  echo "Generated a fresh SESSION_SECRET for this session (save it to production/.env to persist)."
fi

healthy() { curl -fsS "http://localhost:$PORT/healthz" >/dev/null 2>&1 && curl -fsS "http://localhost:$PORT/readyz" >/dev/null 2>&1; }

if healthy; then
  echo "Production is already running at http://localhost:$PORT"
  exit 0
fi

if command -v docker >/dev/null 2>&1; then
  echo "Docker detected — starting production via Docker Compose (persistent volume)..."
  (cd "$CHURCH" && docker compose up -d --build)
else
  echo "Docker not found — starting production natively with Node (persistent SQLite file)..."
  export DB_FILE="${DB_FILE:-$CHURCH/data/production.db}"
  (cd "$CHURCH" && npm ci --omit=dev && npm run check:config)
  (cd "$CHURCH" && nohup node server/app.js > "$ROOT/production/prod.log" 2> "$ROOT/production/prod.err.log" & echo $! > "$ROOT/production/prod.pid")
  echo "Started production server (PID $(cat "$ROOT/production/prod.pid")). Logs: production/prod.log"
fi

for _ in $(seq 1 30); do healthy && break; sleep 1; done

if healthy; then
  echo ""
  echo "Production is up: http://localhost:$PORT"
  echo "First step: open http://localhost:$PORT/signup and create the first admin account."
  echo "No SMTP configured by default: verification emails are spooled to church-admin/data/mail-outbox.jsonl — open the newest line for the verify link."
  echo "Stop: ./production/stop.sh   Backup: (cd church-admin && npm run backup)"
else
  echo "Production did not become healthy on port $PORT. Check production/prod.err.log (native) or: docker compose logs (Docker)." >&2
  exit 1
fi
