# Production setup (easy path)

The Vercel deployment is the **demo** (seeded content, ephemeral data).
Production runs separately with this one command from the repo root:

```powershell
# Windows (Bypass only for this process — needed where script execution is disabled)
powershell -ExecutionPolicy Bypass -File .\production\setup.ps1
```

```bash
# Linux / macOS
./production/setup.sh
```

Stop it anytime with `.\production\stop.ps1` / `./production/stop.sh`.

## What the setup does

1. **First run only:** creates `production/.env` with a generated
   `SESSION_SECRET` (never commit this file — it's gitignored).
2. **Docker detected?** Starts the production stack via Docker Compose
   (`church-admin/docker-compose.yml`): non-root container, SQLite on a
   named persistent volume, healthcheck on `/healthz`.
3. **No Docker?** Falls back to native Node: installs production
   dependencies (`npm ci --omit=dev`), verifies config
   (`npm run check:config` — refuses to start on misconfiguration), and
   launches the server with a persistent DB at
   `church-admin/data/production.db`.
4. Waits for `/healthz` + `/readyz`, then prints the URL.

Re-running is safe: if production is already healthy it just reports it.

## First admin account

Open **http://localhost:3000/signup** and create the workspace. Production
signups verify email before first login:

- With SMTP configured (`SMTP_HOST` etc. in `church-admin/.env`): the
  verification link arrives by email; click it, then log in.
- Without SMTP (default): messages are spooled to
  `church-admin/data/mail-outbox.jsonl` — open the newest line, copy the
  `/verify-email?token=…` link, and open it in your browser.

Then invite teammates from **Team** (sidebar, admins only): members can
edit, viewers are read-only, invites arrive the same way (email or outbox).

## Day-to-day

| Task | Command |
|---|---|
| Start / stop | `powershell -ExecutionPolicy Bypass -File .\production\setup.ps1` / `stop.ps1` (or the `.sh` versions) |
| Health | `curl localhost:3000/healthz` and `/readyz` |
| Backup | `cd church-admin; npm run backup` → `backups/church-<timestamp>.db` |
| Update | `git pull`, then re-run setup (Docker rebuilds; native re-runs `npm ci`) |
| Config check | `cd church-admin; npm run check:config` |

The production data file is separate from the demo database
(`data/production.db` native, volume in Docker), so demo and production can
coexist on one machine. Behind a real domain, terminate TLS with your
reverse proxy and point it at `localhost:3000`. Full details, limitations,
and the go-live checklist: [`../docs/production.md`](../docs/production.md).
