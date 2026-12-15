# Operations

## Commands

From the repo root the scripts delegate into `church-admin/`; from
`church-admin/` they run directly. Node **>= 22.13** is required
(built-in `node:sqlite`).

| Command | What it does |
|---|---|
| `npm install` | Install `express` + `ejs` (only deps) |
| `npm run seed` | Create the demo workspace if missing (idempotent) |
| `npm run reset` | Rebuild the demo workspace with fresh dates (other workspaces kept) |
| `npm start` | Run on `PORT` (default 3000) |
| `npm run dev` | `node --watch` reload server |
| `npm run host` | LAN mode: prints shareable Wi-Fi URL for judge phones |
| `npm test` | Engine tests: recurrence + conflicts (in-memory DB, no server) |
| `npm run smoke` | Route smoke test — needs a running server in another terminal |
| `npm run build` | Explicit no-op (server-rendered app; there is no build step) |
| `npm run backup` | Snapshot the SQLite DB into `backups/` (`VACUUM INTO`) |
| `npm run check:config` | Print effective config; exit 1 if production config is invalid |

Demo login: `sarah@bayanihan.church` / `demo1234`, or the one-click
**Use the demo workspace** button.

## Full local verification sequence

```bash
npm test                                   # 25 engine tests
npm run seed
npm start                                  # terminal 1
npm run smoke                              # terminal 2 → expect 31/31
curl localhost:3000/healthz                # {"ok":true,…}
```

CI (`.github/workflows/ci.yml`) runs exactly this on every push/PR with
Node 24.

## Production mode (real data)

For anything beyond the demo, run **production mode** — see
[production.md](./production.md) for the full guide (Docker quick-start with
persistent volume, fail-fast config checks, backups, go-live checklist).
Short version:

```bash
export APP_ENV=production SESSION_SECRET="$(openssl rand -hex 32)"
docker compose up -d --build   # from church-admin/, or npm start on a VM
npm run check:config           # must exit 0 before starting
```

In production mode the demo workspace is never auto-seeded, `/demo-login`
returns 404, passwords need 12+ characters, and the server refuses to start
without a valid secret and a non-ephemeral `DB_FILE`.

## Deploying to Vercel

The repo is production-deployed at
**https://bayanihan-church-admin.vercel.app** (project
`bayanihan-church-admin`). Two supported shapes:

- **Repo root (default):** root `vercel.json` rewrites all traffic to root
  `api/index.js` → `church-admin/server/app.js`; root `package.json`
  provides the dependencies.
- **`church-admin/` as Root Directory:** its own `vercel.json` +
  `api/index.js` do the same job.

Publishing updates — pick one:

1. **Manual (works today):** `npx vercel deploy --prod` from the repo root
   (requires `vercel login` once).
2. **Automatic on push:** connect the GitHub repo in project
   Settings → Git. Prerequisites: the Vercel account needs a **GitHub Login
   Connection**, and the **Vercel GitHub App must be installed on the repo
   owner account** (`Bulaong-RuznielM`) by that account holder — other
   accounts' sessions can't install it on someone else's account. After
   connecting, pushes to `main` deploy to production; other branches/PRs
   get preview URLs.

Verify any deployment with:

```bash
curl -i https://bayanihan-church-admin.vercel.app/healthz   # {ok:true}, server: Vercel
curl   https://bayanihan-church-admin.vercel.app/            # landing renders
# then in a browser: demo-login → dashboard → calendar → one API-backed page
```

Local no-login checks (used during development): cold-start simulation
processes requiring each `api/index.js` with `VERCEL=1` and a deleted
tmp DB; `@vercel/nft` tracing to prove `includeFiles` coverage;
`vercel dev --local` works without login on macOS/Linux but on Windows
needs Developer Mode/admin for builder-install symlinks (`EPERM`).

## Data behavior by environment

| Environment | DB location | Persistence |
|---|---|---|
| Local dev | `church-admin/data/church.db` | Durable file; `npm run reset` rebuilds demo only |
| LAN host (`npm run host`) | same local file | Durable while the laptop runs |
| Vercel | `/tmp/bayanihan-church.db` (or `DB_FILE`) | **Ephemeral** — demo reseeds on cold start; signups/edits/sessions are lost when the instance recycles |

For real church data beyond the demo, migrate `server/services/` to an
external database; the service-layer boundary is designed for exactly that.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `login_required` from `vercel build` | Build needs a prior authenticated `link`/`pull`; use `vercel dev --local` for no-login local emulation, or log in |
| `EPERM … symlink … builders-vlt` in `vercel dev` (Windows) | Enable Windows Developer Mode or use an elevated terminal |
| `No Output Directory named "public"` | `vercel.json` must keep `"outputDirectory": "public"` (+ root `public/.gitkeep`) — see configuration.md |
| EJS `*.ejs` file-not-found under Vercel | Views/public weren't bundled: check `functions.api/index.js.includeFiles` in the applicable `vercel.json` |
| Login loop on LAN HTTP | `NODE_ENV=production` was set over plain HTTP — the Secure cookie is dropped by the browser. Unset it for `npm run host` |
| Intermittent bounce to /login after signing in on Vercel | DB-backed sessions are per-instance; set `SESSION_SECRET` in Production (see configuration.md) and redeploy |
| Smoke test fails on ids after reseed | Expected pre-fix behavior is gone: smoke resolves demo ids from the DB at runtime. If it still fails, restart the server (stale in-memory routes) |
| Port already in use | Another server is running; `npm run host` checks this explicitly. Change `PORT` |

## Known limitations

- Serverless data is ephemeral (above). Sessions don't survive cold starts.
- No CSRF tokens — state-changing forms rely on `SameSite=Lax` cookies and
  POST-only logout. No email verification or password reset.
- Roles exist in the data model but only the admin conflict-override is
  role-gated; within a workspace everyone sees the same data. Notes are the
  exception (per-user).
- Failed-login throttling is in-memory per instance (best-effort on
  serverless), not a distributed rate limiter.
- Demo credentials are public by design; don't reuse this deployment for
  real member data.
- `node:sqlite` prints an `ExperimentalWarning` on some Node versions —
  harmless stderr noise.

## Performance notes (current state)

- Conflicts engine: SQL-time-bounded room/slot scans, single-query volunteer
  overlap, `summaryOnly` mode for list/calendar (skips per-event
  roles/checklist queries).
- `Intl.DateTimeFormat` instances cached per timezone; one upcoming-events
  query serves both dashboard strips; list endpoints are capped
  (150/500 rows); production enables EJS view cache.
- Function bundle ≈6.1 MB traced (limit 250 MB); static assets are
  cacheable for 1h in production and also serve from the `public` output
  directory when the project root is `church-admin/`.
