# Handover — Bayanihan Church Admin (FaithTech 2026)

**To:** Ruzniel M. Bulaon (repo owner, `Bulaong-RuznielM`)
**From:** Girom Kenji R. Pacho (via The Concat Coders workspace)
**Status:** Work stopped here — the system below is complete, tested, and deployed. This file is everything you need to run, update, and own it from here.

---

## TL;DR

- **Demo (public):** https://bayanihan-church-admin.vercel.app — login with **Use the demo workspace** or `sarah@bayanihan.church` / `demo1234`. Data is a seeded demo that resets on cold starts.
- **Production:** run the one-command setup below on any machine/server. Real workspaces, persistent database, no demo content.
- **Your one required action:** install the Vercel GitHub App on this repo (section 2, ~1 minute). Everything else is already done.
- **Code docs:** start at [`docs/README.md`](docs/README.md) — architecture, routes/API, database, configuration, file-by-file index, operations, production guide.

---

## 1. What you own now

| Piece | Where | Notes |
|---|---|---|
| GitHub repo | `Bulaong-RuznielM/FaithTech_2026_The_Concat_Coders` (branch `main`) | Source of truth. Latest work is pushed and green. |
| Vercel project | `bayanihan-church-admin` on account `pachogiromkenjivercel-7422` | Serves the **demo** at the URL above. Production does **not** run on Vercel (ephemeral storage — see section 4). |
| Production instance | Runs where you deploy it (section 3) | One was set up and verified on Girom's machine; its secret lives in that machine's `production/.env` (gitignored, not in this repo). Your own setup generates your own. |
| Local secrets | `production/.env`, `church-admin/.env` if created | **Never commit these.** They are gitignored. |

## 2. Your required action: enable auto-deploy from GitHub

The Vercel project's GitHub Login Connection is already done. The only missing piece is the **Vercel GitHub App installation on this repository**, which GitHub only allows the repo (organization/account) owner to approve.

1. Log in to GitHub as **Bulaong-RuznielM**.
2. Open https://github.com/apps/vercel/installations/new
3. Select **Bulaong-RuznielM**, choose this repository (or all repositories), and click **Install**.
4. Connect the repo to the project — either:
   - **Dashboard:** Vercel project → Settings → Git → Connect Git Repository → select this repo, or
   - **CLI** (from a logged-in machine): `npx vercel git connect --project bayanihan-church-admin --yes https://github.com/Bulaong-RuznielM/FaithTech_2026_The_Concat_Coders.git`

After that: **every push to `main` auto-deploys to production** at the URL above; other branches/PRs get preview URLs. Until this is done, updates are published manually with `npx vercel deploy --prod` from the account that owns the Vercel project.

## 3. Production setup (easy, one command)

From the repo root on the machine/server that will host production:

```powershell
# Windows (Bypass only for this process)
powershell -ExecutionPolicy Bypass -File .\production\setup.ps1
```

```bash
# Linux / macOS
./production/setup.sh
```

What it does: generates `production/.env` with a random `SESSION_SECRET` (first run only), uses Docker Compose if Docker is available (persistent volume, non-root container), otherwise falls back to native Node with a persistent DB at `church-admin/data/production.db`, verifies config (`npm run check:config` must pass), waits for `/healthz` + `/readyz`, and prints the URL. Re-running is safe.

First steps after setup:

1. Open http://localhost:3000/signup and create the first admin account (you'll be signed in immediately — just email + password, 12+ characters in production).
2. Invite teammates later only if/when user management is added back (see Limitations).
3. Back up regularly: `cd church-admin; npm run backup` → `backups/church-<timestamp>.db`.
4. Stop with `production/stop.ps1` / `stop.sh`. Update with `git pull`, then re-run setup.

Full guide, manual Docker/bare-metal paths, and go-live checklist: [`docs/production.md`](docs/production.md) and [`production/README.md`](production/README.md).

## 4. Demo vs production — the important distinction

| | Demo (Vercel) | Production (your host) |
|---|---|---|
| URL | https://bayanihan-church-admin.vercel.app | http://localhost:3000 or your domain |
| Data | Seeded demo (40 members, services, deliberate conflict…) | Real workspace you create; starts empty of people/events except template roles on events you create |
| Persistence | **Ephemeral** — DB in serverless `/tmp`, reseeds on cold start; edits/signups may vanish | **Persistent** file/volume; survives restarts |
| Demo login | Available (`sarah@bayanihan.church` / `demo1234`) | Disabled (404) |
| Password minimum | 8 | 12 |
| Config guard | None needed | Refuses to start without `SESSION_SECRET` (≥32 chars) and a non-temp `DB_FILE` |

## 5. How to update the demo on Vercel

- **After section 2 is done:** just push to `main` — Vercel deploys automatically. Watch it in the Vercel dashboard Deployments tab.
- **Before that:** account holder runs `npx vercel deploy --prod --yes --project bayanihan-church-admin --verify` from the repo root (the `--verify` flag checks the live URL after deploying).
- The stable URL above always points to the newest production deployment and does not expire while the project exists. The long per-deployment URLs are replaced and eventually deleted (30-day retention) — always share the short URL.

## 6. Codebase map (short version)

- `church-admin/server/app.js` — Express entry, middleware, error handling
- `church-admin/server/routes/` — one router per page group (+ JSON API)
- `church-admin/server/services/` — **all SQL lives here**, workspace-scoped
- `church-admin/server/db/` — SQLite connection, `schema.sql`, demo seeder
- `church-admin/server/lib/` — formatting (Manila time), recurrence, templates, cookies/icons
- `church-admin/server/auth/` — scrypt passwords + DB/stateless sessions
- `church-admin/views/`, `public/` — EJS pages, CSS design system, vanilla JS
- `church-admin/scripts/` — `smoke.js` (31 route checks), `engine-test.js` (25 unit tests), `backup.js`, `check-config.js`, `host.js` (venue Wi-Fi)
- `api/index.js` + `vercel.json` (root and in `church-admin/`) — Vercel serverless wiring
- `docs/` — complete documentation set; start at `docs/README.md`
- `SIM.md` — append-only log of every failure hit during development (read `AGENTS.md` for the rule before changing things)

## 7. Verification status (at handover)

- Demo: engine tests **25/25**, smoke test **31/31**, security/boundary/integration probes and the straight-line user path (landing → demo login → create/overlap-block/override → logout) all pass.
- Production: fail-fast config, demo-login disabled, CSRF origin rejection, 12-char policy, backup script — all pass.
- Live Vercel demo re-verified after the last deploy (health, landing, CSS, demo login, dashboard, calendar, API; no source files exposed).
- Preflight deploy-readiness check on the public repo scored **95/100** (one false-positive lockfile finding; the lockfile is committed).

## 8. Known limitations (honest list)

- **No email features**: by decision at handover, there is no email verification, password reset, magic-link, or Google sign-in. Login is email + password only. (These were built and then deliberately reverted — see git history `70ec35f`/`1a3c887` and their reverts if you ever want them back.)
- **Single-host SQLite**: production is designed for one small church on one host (Docker volume or VM). Not horizontally scalable; for scale, migrate `server/services/` to Postgres/libSQL (the layer boundary is designed for it).
- **Roles are minimal**: signup creates one admin; there is no team-invite/user-management UI in this version. Everyone signed in shares the workspace.
- **CSRF** relies on the Origin/Referer guard + `SameSite=Lax` cookies (no tokens).
- **Login throttling** is in-memory per process (15-min window).
- Demo credentials (`demo1234`) are public by design — that's fine for the demo deployment only; production mode never seeds them.
- The Docker image build itself was not run on the dev machine (Docker wasn't installed there); the native production path was verified end-to-end instead. First `docker compose up --build` on your host is the remaining smoke test.

## 9. Useful commands

```bash
# Local demo
cd church-admin && npm install && npm run seed && npm start   # http://localhost:3000
npm test          # engine tests (no server needed)
npm run smoke     # with server running in another terminal

# Production config sanity (must exit 0 in production)
cd church-admin && npm run check:config

# Backup / restore
npm run backup    # writes backups/church-<timestamp>.db
# Restore: stop the app, replace the DB file with a snapshot, start again.
```

Questions about any decision above: the git history and [`SIM.md`](SIM.md) record *why* things were done this way (including the reverted email work), and [`docs/`](docs/README.md) explains the current design end to end.

Good luck — and thank you for owning the repo! 🙏
