# Production mode

The same codebase runs in two modes. **Demo mode** (default) is what the
hackathon deployment uses — seeded content, one-click demo login, ephemeral
data acceptable. **Production mode** (`APP_ENV=production`) is for real
church data: no public demo surface, fail-fast configuration, persistent
storage, and deployment tooling.

## Demo vs production

| Aspect | Demo (default) | Production (`APP_ENV=production`) |
|---|---|---|
| Demo workspace auto-seeded on boot | Yes | **Never** (explicit `npm run seed` only) |
| `POST /demo-login` + credentials on login page | Yes | **404 / hidden** |
| Password minimum at signup | 8 chars | **12 chars** |
| `SESSION_SECRET` | Optional (DB sessions) | **Required, ≥32 chars — server refuses to start without it** |
| Database | `data/church.db` locally, `/tmp` on Vercel | **Persistent path required** — a `DB_FILE` inside the OS temp dir also refuses startup |
| Sessions | DB-backed, or stateless if secret set | Stateless signed tokens (secret required) |
| CSRF | Origin/Referer guard on mutating requests (both modes) | same |
| Request logging | Off unless `LOG_REQUESTS=1` | **On** (one line per dynamic request) |
| HSTS | Sent over HTTPS requests | same |
| Graceful shutdown | SIGTERM/SIGINT close (Linux) | same, required path |
| Health probes | `/healthz` (liveness), `/readyz` (DB) | same |

`DEMO_MODE=1/0` overrides the demo default explicitly in either mode;
turning it on in production is itself a startup refusal
(`productionProblems()` in `server/config.js`, also runnable via
`npm run check:config`).

## Quick start — one-command setup (easiest)

From the repo root:

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File .\production\setup.ps1
```

```bash
# Linux / macOS
./production/setup.sh
```

The script generates `production/.env` (with `SESSION_SECRET`) on first run,
then uses Docker Compose when Docker is available (persistent named volume)
or falls back to native Node with `church-admin/data/production.db`. It
verifies config, waits for `/healthz` + `/readyz`, and prints the URL.
Stop with `production/stop.ps1` / `production/stop.sh`. See
[`../production/README.md`](../production/README.md). The manual paths
below remain fully supported.

## Quick start — Docker (manual)

Requires Docker. The image runs the app as a non-root user with the SQLite
file on a named volume:

```bash
cd church-admin
export SESSION_SECRET="$(openssl rand -hex 32)"
docker compose up -d --build
curl localhost:3000/healthz     # {"ok":true,…}
curl localhost:3000/readyz      # {"ok":true,"database":"ok"}
```

Then open the app, create the first workspace via **Create your workspace**
(signup), and you're live — no demo data exists. Put TLS in front (your
reverse proxy or a platform router terminating HTTPS → `localhost:3000`);
the app sets HSTS automatically on HTTPS requests and the session cookie is
`Secure` under `NODE_ENV=production`.

Without compose:

```bash
docker build -t bayanihan-church-admin church-admin
docker run -d --name bayanihan-church-admin -p 3000:3000 \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -v bayanihan-data:/data bayanihan-church-admin
```

(The Dockerfile already sets `APP_ENV=production`, `NODE_ENV=production`,
`DB_FILE=/data/church.db`, a non-root `node` user, and a `/healthz`
healthcheck.)

## Quick start — bare Node host / VM

```bash
cd church-admin
npm ci --omit=dev
export APP_ENV=production NODE_ENV=production PORT=3000
export SESSION_SECRET="$(openssl rand -hex 32)"
export DB_FILE=/var/lib/bayanihan-church/church.db   # persistent, backed-up path
npm run check:config   # must print no productionProblems
npm start              # refuses to boot until the checks pass
```

Run it under your process manager of choice (systemd/pm2/Docker) with the
same env; SIGTERM/SIGINT trigger graceful shutdown (close server, close DB).

## Backups

```bash
npm run backup   # VACUUM INTO backups/church-<timestamp>.db (WAL-safe snapshot)
```

`BACKUP_DIR` overrides the destination. Schedule it with cron/systemd-timer
and copy snapshots off-host. Restoring = stop the app, replace the DB file
with a snapshot, start. (On Vercel `/tmp` there is nothing durable to back
up — another reason production data belongs on the Docker/VM path.)

## Updating production

```bash
git pull
docker compose up -d --build   # or: npm ci --omit=dev && pm2 restart bayanihan
curl localhost:3000/readyz
```

Schema changes are applied automatically at boot (`schema.sql` + migrations
in `server/db/index.js` are idempotent); there are no manual migration
commands. Take a backup before updating major versions.

## Vercel note

The current Vercel deployment is intentionally the **demo**: serverless
instances have ephemeral `/tmp` storage, so even in production mode Vercel
cannot offer durable SQLite data, and startup validation would (correctly)
refuse a tmpdir `DB_FILE`. Use Vercel for the public demo; use Docker/VM
(any long-lived host with a volume) for production data — or migrate the
service layer to an external Postgres/libSQL database later (all SQL is
isolated in `server/services/`, and the sync `node:sqlite` API usage is
confined to `server/db/index.js`).

## Go-live checklist

- [ ] `APP_ENV=production`, `NODE_ENV=production`
- [ ] `SESSION_SECRET` ≥32 random chars set (secret manager / host env — never committed)
- [ ] `DB_FILE` on a persistent volume; backup job scheduled + restore tested once
- [ ] `npm run check:config` exits 0 with no `productionProblems`
- [ ] TLS in front (HTTPS redirect + valid cert) — sessions are `Secure`
- [ ] First admin workspace created via signup; demo login verified 404
- [ ] `/healthz` + `/readyz` wired into your host's health checks
- [ ] Logs shipped somewhere (stdout is fine for Docker/journald)
- [ ] Update procedure above tested once on staging

## Remaining limitations (honest list)

- **Single-writer SQLite**: fine for one small church on one host; not a
  horizontally-scaled multi-instance database. For scale or managed
  backups/HA, migrate `server/services/` to Postgres/libSQL (async driver).
- Email verification, password reset, and invites are implemented
  (single-use hashed tokens), but **delivery needs SMTP** (`SMTP_HOST` etc.
  in `church-admin/.env`): without it, messages spool to
  `church-admin/data/mail-outbox.jsonl` for local/operator recovery.
  Production startup warns loudly when SMTP is unset.
- No CSRF tokens; mutating requests are Origin/Referer-checked and cookies
  are `SameSite=Lax` (defense in depth, not a token scheme).
- Roles are enforced as admin/member/viewer (viewers read-only; team
  settings admin-only), but there is no per-object ownership beyond notes
  (per-user) — workspace members otherwise share access.
- Login throttling is in-memory per process (15 min window) — adequate for a
  single-instance deployment, not a distributed limiter.
- Docker image verified by native production-mode runs on this codebase;
  `docker build` itself was not exercised on the dev machine (Docker wasn't
  installed there) — run the quick-start above on first use.
