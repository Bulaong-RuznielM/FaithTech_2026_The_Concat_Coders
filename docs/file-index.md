# File index

Every owned source file, its purpose, and its key exports. Generated files
(`node_modules/`, `data/church.db*`, `.vercel/`) are excluded.

## Repo root

| File | Purpose |
|---|---|
| `vercel.json` | Root Vercel project: rewrite-all to `api/index.js`, `outputDirectory: public`, function `includeFiles` for views/public/schema |
| `api/index.js` | Serverless entry (root project): re-exports `church-admin/server/app` |
| `package.json` / `package-lock.json` | Root project manifest: same `express`/`ejs` deps + `engines` so a default Vercel import works; scripts delegate into `church-admin/` |
| `.env.example` | Root env template (mirrors church-admin's) |
| `.gitignore` / `.vercelignore` | Ignore rules; `.vercelignore` additionally excludes deck assets + local DB/node_modules from uploads |
| `public/.gitkeep` | Placeholder so the root `outputDirectory: public` exists at build time |
| `.github/workflows/ci.yml` | CI: `npm ci` → engine tests → seed → server + `/healthz` wait → smoke |
| `production/setup.ps1` / `setup.sh`, `stop.*` | One-command production setup/stop (secret generation, Docker or native Node, health wait) — see `production/README.md` |
| `README.md` | Repo overview, team/event context, quick start |
| `AGENTS.md` / `SIM.md` | Agent rules; append-only failure log (see the SIM rule in AGENTS.md) |
| `FaithTech_Context.md`, `LICENSE` | Event context brief; MIT license |
| `Bayanihan_Church_Admin_FaithTech2026.pdf/.pptx`, `Bayanihan_Deck_Assets/` | Pitch deck + screenshots (excluded from Vercel uploads) |

## church-admin/ — the application

### Entry and configuration

| File | Purpose / key exports |
|---|---|
| `server/app.js` | Express app: middleware chain, locals, boot-once seeding, mounts all routers, `/healthz`, `/favicon.ico`, 404 + error handlers. Exports `app` (+ `ensureDemoData`, `ensureSeries`) |
| `server/config.js` | `.env` loader + typed settings object (`port`, `dbFile`, `onVercel`, demo credentials, timezone) |
| `api/index.js` | Serverless entry (church-admin as Root Directory): re-exports `server/app` |
| `vercel.json` | Church-admin-root Vercel config (same shape as root) |
| `package.json` | App manifest: `start/host/dev/seed/reset/smoke/test/build/backup/check:config` scripts, `engines >=22.13.0`, deps `express`, `ejs` |
| `Dockerfile` / `docker-compose.yml` / `.dockerignore` | Production image (non-root, `/data` volume, healthcheck) — see [production.md](./production.md) |

### Auth (`server/auth/`)

| File | Purpose / key exports |
|---|---|
| `index.js` | DB-backed sessions: `createSession`, `loginUser`, `endSession`, `currentUser`, `attachUser`, `requireAuth` |
| `password.js` | scrypt hashing: `hashPassword`, `verifyPassword` (constant-time, never throws) |

### Database (`server/db/`)

| File | Purpose / key exports |
|---|---|
| `index.js` | Connection lifecycle: `getDb` (WAL, FK, migrations, tmpdir fallback), `closeDb`, `tx(fn)` |
| `schema.sql` | All tables + indexes (`CREATE TABLE/INDEX IF NOT EXISTS`) |
| `seed.js` | Demo factory: `seedContent`, `resetDemo`, `createWorkspace`; CLI when run directly (`seed`/`reset` scripts) |

### Libraries (`server/lib/`)

| File | Purpose / key exports |
|---|---|
| `format.js` | Manila-time formatting with cached `Intl` formatters: `fmtDate/Time/Stamp/DateTime`, `phtDateKey`, `todayKey`, `monthMatrix/Label`, `relative`, `greeting`, `isValidDayKey`, `timeInput` |
| `http.js` | Cookies + flash: `parseCookies`, `setCookie`, `clearCookie`, `setFlash`, `readFlash`; redirect guards `safeNext`, `safeSameOriginPath` |
| `icons.js` | Inline SVG icon set: `icon(name, size, cls)` (sanitized args), `paths` |
| `mailer.js` | Outbound mail: SMTP via nodemailer when `SMTP_HOST` set, else JSONL outbox spool (`sendMail`) |
| `recurrence.js` | Pure recurrence expansion on PHT date keys: `occurrencesBetween`, `occurrenceDateSet`, `phtDateKey` (capped, throws on invalid keys) |
| `event-templates.js` | Per-type planning templates: `TYPES`, `TEMPLATES`, `templateFor`, `checklistFor` |

### Services (`server/services/` — all SQL lives here)

| File | Domain / key exports |
|---|---|
| `events.js` | Events + children aggregates: `list`, `get`, `upcoming`, `past`, `between`, `byMonth`, `forDay`, `create`, `update`, `setStatus`, `addHistory`, counts |
| `conflicts.js` | Scheduling checks: `findConflicts` (room/capacity/volunteer + optional info findings), `suggestSlots`, `formatPht` |
| `planning.js` | Mutations: `addRole/removeRole`, `assign/setAssignmentStatus/removeAssignment`, checklist toggle/add/remove, schedule + resource CRUD, `suggestVolunteers` |
| `series.js` | Recurring series: `create`, `materialize` (idempotent), `extendUpcoming`, `get`, `eventsForSeries`, `addDays` |
| `members.js` | Directory: `list` (escaped LIKE search), `get`, `groups`, `counts`, `eventsFor`, `create` |
| `announcements.js` | `list`, `latest`, `counts`, `create`, `publish`, `remove` |
| `tasks.js` | `list`, `counts`, `create`, `toggle`, `remove` |
| `notes.js` | Per-user notes: `list`, `add`, `remove` (workspace + user scoped) |
| `rooms.js` | `list`, `get`, `findByName`, `ensureDefaults`, `DEFAULTS` |
| `users.js` | Lookups + workspace user admin: `listWorkspaceUsers`, `createUser`, `setRole`, `removeUser`, `setEmailVerified`, `updatePassword` (bumps token version), `deleteUserSessions` |
| `auth-tokens.js` | Single-use hashed tokens: `createToken`, `consumeToken` (verify/reset/invite) |
| `throttle.js` | DB-backed attempt throttling: `isThrottled`, `recordAttempt`, `clearAttempts` |
| `stats.js` | `dashboard` (workspace stats), `overview` (landing counters) |

### Routes (`server/routes/`)

| File | Mount | Purpose |
|---|---|---|
| `landing.js` | `/` | `GET /` landing with demo counters |
| `auth.js` | `/` | `/login`, `/demo-login`, `/signup`, `POST /logout` (+ throttling) |
| `app.js` | `/app` | Dashboard |
| `calendar.js` | `/app/calendar` | Month/week/day/agenda rendering with filters and lanes |
| `events.js` | `/app/events` | List, create/edit (validation + conflict gate), detail tabs, status, planning sub-actions |
| `members.js` | `/app/members` | Directory pages |
| `announcements.js` | `/app/announcements` | Announcement pages |
| `tasks.js` | `/app/tasks` | Task pages (same-origin Referer redirect) |
| `notes.js` | `/app/notes` | Notes pages (form posts) |
| `api.js` | `/api` | JSON: event feed, conflict check, slot suggestions, quick notes |
| `settings.js` | `/app/settings` | Team management (admin-only): user list, email invites, role changes, removal |

Full parameter/response detail: [routes-and-api.md](./routes-and-api.md).

### Views (`views/`)

| File | Purpose |
|---|---|
| `layouts/base_start.ejs` / `base_end.ejs` | App shell: head (fonts, CSS, JS, favicon), sidebar, topbar, user chip, logout form |
| `layouts/auth_start.ejs` / `auth_end.ejs` | Auth/landing shell head + card wrapper |
| `layouts/partials/sidebar.ejs` | Main navigation + signed-in user footer |
| `layouts/partials/rail.ejs` | Dashboard right rail: announcements, upcoming dates, quick-note form |
| `layouts/partials/flash.ejs` | One-shot flash message banner |
| `pages/landing.ejs` | Marketing landing with live demo stats |
| `pages/login.ejs` / `signup.ejs` | Auth forms (values re-rendered escaped on error) |
| `pages/dashboard.ejs` | Dashboard cards + rail include |
| `pages/calendar.ejs` | Month grid / week lanes / day / agenda markup |
| `pages/events.ejs` | Planning list with scope tabs, filters, team/checklist meters |
| `pages/event-form.ejs` | Create/edit form with conflict panel + admin override checkbox |
| `pages/event-detail.ejs` | Tabs: overview, team, planning, conflicts, history |
| `pages/members.ejs` / `member-detail.ejs` | Directory table + filters; profile with serving history |
| `pages/announcements.ejs` / `tasks.ejs` / `notes.ejs` | CRUD list pages with `#new` add panels |
| `pages/error.ejs` / `404.ejs` | Standalone error shells (must not depend on app layout locals beyond `title`/`churchName`/`user`, all defaulted by their handlers) |
| `pages/reset-password.ejs` | Password reset + invite-acceptance form (mode-switched) |
| `pages/login-link.ejs` | Magic-link confirmation page (names the account before consuming the token) |
| `pages/settings-users.ejs` | Team management: invite form, role selects, removal |

### Public assets (`public/`)

| File | Purpose |
|---|---|
| `css/tokens.css` | Design tokens: colors (dark/light), type scale, spacing, radii |
| `css/base.css` | Reset/base styles, layout primitives |
| `css/components.css` | Component styles (buttons, cards, tables, forms, badges…) |
| `css/schedule.css` | Calendar grid, week lanes, event chips, planning meters |
| `js/theme.js` | Dark/light toggle persisted in localStorage |
| `js/timezone.js` | `[data-utc]` → viewer-local time conversion |
| `js/app.js` | Flash dismiss, sidebar drawer, confirm dialogs, quick-note AJAX, carousel, print, `#new` deep links |
| `js/event-form.js` | Recurrence field disabling + live conflict check rendering |

### Scripts (`scripts/`)

| File | Purpose |
|---|---|
| `smoke.js` | Live route smoke test (31 checks: public pages, auth, every app page, form writes, API, 404s; cleans up after itself). Needs a running server |
| `backup.js` | WAL-safe SQLite snapshot via `VACUUM INTO` (`npm run backup`) |
| `check-config.js` | Print effective config (secrets redacted); exit 1 on production problems (`npm run check:config`) |
| `engine-test.js` | Pure unit tests for recurrence + conflicts against an in-memory DB (25 tests, no server) |
| `host.js` | LAN hosting: port check, seed/extend, listen on all interfaces, print shareable URLs |
