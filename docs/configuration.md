# Configuration

All runtime configuration flows through `server/config.js`, which loads
`church-admin/.env` if present (simple `KEY=value` parser: uppercase keys
only, quoted values unquoted, trailing ` # comments` stripped; **existing
process env always wins** over file values) and exports typed settings.
Templates live at repo-root `.env.example` and `church-admin/.env.example`.

## Variables

| Variable | Default | Used by | Notes |
|---|---|---|---|
| `PORT` | `3000` | config.js | Invalid/out-of-range values fall back to 3000. **On Vercel this is irrelevant** — the function is reached via rewrites; it still binds dynamically anywhere `listen` runs |
| `HOST` | `0.0.0.0` | config.js | Local/LAN bind address (`npm run host`) |
| `CHURCH_NAME` | `Bayanihan Bible Church` | config.js | Shown when signed out; workspace name wins when signed in |
| `SESSION_HOURS` | `12` | config.js → auth | Session lifetime; invalid values fall back to 12 |
| `SESSION_SECRET` | empty | config.js → auth | When set (long random value, ≥32 chars), sessions become signed stateless tokens (`userId.expiry.hmac`) valid on any instance sharing the secret — **required for reliable logins on Vercel**, where each instance has its own `/tmp` DB and DB-backed sessions minted on one instance are unknown to another. Empty = DB-backed sessions (fine locally). Generate with `openssl rand -hex 32`; set it per-environment in Vercel, never commit a real value |
| `DB_FILE` | see resolution below | config.js, db/index.js | SQLite path; empty = default |
| `NODE_ENV` | unset (local) / `production` (Vercel) | app.js, lib/http.js, static cache | `production` enables: Secure session cookies, 1h static cache, EJS view cache |
| `VERCEL` | unset locally / `1` on Vercel | config.js, app.js | Switches default DB to tmpdir; enables `trust proxy` |
| `SHOW_ERRORS` | unset | app.js error handler | `1` surfaces real error messages (local debugging only — never set in production) |
| `SMOKE_BASE` | `http://localhost:<PORT>` | scripts/smoke.js only | Test-only override for the smoke target |
| `APP_ENV` | `development` | config.js, app.js | `production` turns on production mode (see production.md): demo auto-seed/login off, 12-char passwords, request logging, fail-fast startup validation |
| `DEMO_MODE` | derived | config.js, app.js, routes/auth.js, login view | `1`/`0` (or true/false) forces demo surface on/off; empty/unset = on unless `APP_ENV=production`. Enabling it in production is a startup refusal |
| `BACKUP_DIR` | `church-admin/backups/` | scripts/backup.js only | Destination for `npm run backup` snapshots |
| `LOG_REQUESTS` | unset | app.js | `1` enables per-request logging outside production mode (always on in production) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | unset | routes/auth.js | Optional Google sign-in. Both required; the button and `/auth/google` stay hidden/404 until set. Register redirect URI `<your-origin>/auth/google/callback` in the Google OAuth client |
| `SMTP_HOST` (+`SMTP_PORT`/`SMTP_SECURE`/`SMTP_USER`/`SMTP_PASS`), `MAIL_FROM`, `MAIL_OUTBOX_DIR` | unset | lib/mailer.js | SMTP delivery for verification/reset/invite/magic-link mail; without `SMTP_HOST`, messages spool to `data/mail-outbox.jsonl` (tmpdir fallback on read-only filesystems) |

Not configurable (constants in `server/config.js`): demo credentials
(`sarah@bayanihan.church` / `demo1234` — intentionally public for the demo),
timezone `Asia/Manila`.

## DB file resolution

1. `DB_FILE` when set non-empty.
2. Else, when `VERCEL` is set: `<os.tmpdir()>/bayanihan-church.db`.
3. Else: `church-admin/data/church.db` (created on first run; gitignored).

If opening the resolved path fails for any reason (e.g. read-only
filesystem), `getDb()` retries once with the tmpdir path. Setting
`DB_FILE=` (empty) in a copied `.env.example` therefore behaves exactly like
leaving it unset.

## What "production" changes

With `NODE_ENV=production` (automatic on Vercel production *and* preview
deployments):

- session cookie gains the `Secure` attribute (HTTPS only — do not set this
  for plain-HTTP LAN hosting, or login breaks),
- static assets get `Cache-Control: max-age=3600`,
- EJS compiles and caches templates in memory,
- error responses stay generic unless `SHOW_ERRORS=1`.

For plain-HTTP venue hosting (`npm run host`) leave `NODE_ENV` unset, per
`church-admin/README.md`.

## Vercel project settings that matter

- **Root Directory:** repo root (default; uses root `vercel.json` +
  `api/index.js` + root `package.json`) **or** `church-admin` (uses
  `church-admin/vercel.json` + its `api/index.js` + its `package.json`).
  Both are committed and tested; root is the zero-config default.
- **Framework preset:** Other. There is no build step — root and
  church-admin `package.json` both define `build` as an explicit no-op echo
  so tooling that expects a build script succeeds.
- **Node:** `engines: >=22.13.0` in both package.json files (the app needs
  built-in `node:sqlite`, Node ≥22.5; Vercel maps this to its newest LTS).
- **Environment variables:** none required for a basic deploy, but set
  **`SESSION_SECRET`** (long random value) in Production for reliable
  logins — without it, sessions are DB-backed per instance and a login can
  bounce when the next request lands on a fresh instance. Do not add
  `VERCEL`/`NODE_ENV` manually — the platform sets them.
- **Output directory:** both `vercel.json` files set
  `"outputDirectory": "public"`; the root project carries a
  `public/.gitkeep` placeholder so the directory exists at build time.
