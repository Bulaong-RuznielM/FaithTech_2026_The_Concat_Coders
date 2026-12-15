# Bayanihan Church Admin

A working church admin dashboard built for the **2026 FaithTech Metro Manila Hackathon** by **The Concat Coders**.

It is a real multi-page app with a local SQLite database, seeded demo content, mock authentication, and a design system ported from the team's Penpot mockup. No build step, no external services, no native modules.

## Quick start

Requirements: **Node 22.5+** (uses the built-in `node:sqlite` module). Tested on Node 26.

```bash
cd church-admin
npm install        # express + ejs only
npm run seed       # creates data/church.db with demo data (safe if already seeded)
npm start          # http://localhost:3000
```

Open <http://localhost:3000> and press **Use the demo workspace**, or log in with:

```
sarah@bayanihan.church
demo1234
```

## Host on the venue WiFi

For a live demo where judges open the app on their phones, start it on the local network:

```bash
npm run host
```

It prints something like:

```
This laptop      http://localhost:3000
Wi-Fi            http://192.168.1.23:3000
Demo login       sarah@bayanihan.church / demo1234
```

Share the WiFi address. Both devices must be on the same network.

**If another device cannot load it:**

1. Allow Node through Windows Firewall (admin PowerShell, once):
   ```powershell
   New-NetFirewallRule -DisplayName "Church Admin 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```
   When Windows asks, allow **Node.js** on **Private networks**.
2. Check the WiFi profile: `Get-NetConnectionProfile`. If it says `Public`, switch it with
   `Set-NetConnectionProfile -NetworkCategory Private` (admin), or use `-Profile Any` on the rule for the demo.
3. Guest WiFi sometimes blocks device-to-device traffic (client isolation). Use a phone hotspot or a travel router.
4. The IP can change between sessions; run `npm run host` again to see the current one.

**Keep it alive:** plug in the laptop, disable sleep, and leave the terminal open. Do not set `NODE_ENV=production` for plain HTTP hosting; the session cookie is marked `Secure` and login would fail. Run `npm run reset` before presenting for a clean demo.

**Security:** anyone on that WiFi can open the demo and sign in. Use it for the presentation window only, and close the server afterwards. Do not expose it to the public internet unless you add HTTPS and real authentication.

Useful scripts:

| Command | What it does |
|---|---|
| `npm start` | Run the server |
| `npm run host` | Start on the local network and print the shareable URL |
| `npm run dev` | Run with `node --watch` |
| `npm run seed` | Seed only if the demo workspace does not exist |
| `npm run reset` | Rebuild the demo workspace with fresh dates. Other signed-up workspaces are preserved |
| `npm run smoke` | Run the route smoke test against a running server |
| `npm test` | Run the recurrence/conflict engine tests (no server needed) |

## Pages

| Route | Description |
|---|---|
| `/` | Landing page with demo and create-account calls to action |
| `/login`, `/signup` | Mock auth (real cookie sessions, scrypt-hashed passwords) |
| `/app` | Dashboard: greeting, next events, stats, right rail with announcements, dates and notes |
| `/app/calendar` | Month, week, day and agenda views with filters and conflict badges. Opens on the month of the next event |
| `/app/events` | Planning list with tabs for upcoming, needs attention, drafts and past; role and checklist progress per event |
| `/app/events/new`, `/app/events/:id/edit` | Sectioned planning form with recurrence, room buffers, capacity and conflict checks |
| `/app/events/:id` | Tabs for overview, team and suggestions, run of show, checklist, resources, conflicts and history |
| `/app/members` | Searchable directory, add member, filters |
| `/app/members/:id` | Member profile and serving history |
| `/app/announcements` | Create, publish and delete announcements, filter drafts |
| `/app/tasks` | Create, complete and delete tasks |
| `/app/notes` | Private per-user notes |
| `/api/events?from=&to=` | JSON feed for the calendar |
| `/api/notes` | JSON quick-note endpoint (dashboard rail) |

## Project structure

```
church-admin/
├─ server/
│  ├─ app.js              Express app, middleware, routes, error handling
│  ├─ config.js           Env + church profile (from .env or defaults)
│  ├─ auth/               Sessions, scrypt password hashing, requireAuth
│  ├─ db/
│  │  ├─ schema.sql       Tables, foreign keys, indexes
│  │  ├─ index.js         node:sqlite connection + helpers
│  │  └─ seed.js          Demo content, workspace creation, reset
│  ├─ lib/                Icons, date formatting, cookies, flash
│  ├─ services/           All SQL. One file per domain
│  └─ routes/             One router per page group
├─ views/
│  ├─ layouts/            App shell, auth shell, sidebar, rail, flash
│  └─ pages/              One EJS file per page
├─ public/
│  ├─ css/                tokens.css, base.css, components.css
│  └─ js/                 theme, timezone, app behaviour
├─ scripts/smoke.js       Route smoke test
└─ data/church.db         Created on seed, gitignored
```

All SQL lives in `server/services/`. Pages never query the database directly. Every tenant table has a `workspace_id` and every query filters on it.

**Full codebase documentation** (architecture, routes/API reference, database schema, configuration, file-by-file index, operations) lives in [`../docs/`](../docs/README.md) at the repo root.

## Editing guide

**Change the church name or demo login:** copy `.env.example` to `.env` and edit `CHURCH_NAME`. The demo email and password are in `server/config.js`.

**Change demo content:** edit `server/db/seed.js` (members, events, announcements, tasks, notes) and run `npm run reset`. Dates are generated relative to today, so the demo always has upcoming events.

**Change colors or type:** edit `public/css/tokens.css`. Dark and light values live side by side, and the UI reads only variables. Components are in `public/css/components.css`.

**Change a page:** edit the matching file in `views/pages/`. Shared chrome is in `views/layouts/`.

**Add a table or query:** update `server/db/schema.sql`, add the query to the relevant file in `server/services/`, and call it from a route. The schema is applied automatically on boot and seed.

## Timezones

Events are stored in UTC. The server renders Manila time (PHT, UTC+8) with a clear label, and `public/js/timezone.js` converts each timestamp to the viewer's local zone using `Intl.DateTimeFormat`. With JavaScript off, the Manila time still displays. New events are entered in PHT on the events page.

## Design

Ported from the Penpot "FaithTech UI" mockup in the same repository:

- **Dark mode is primary**, with a full light theme; the toggle persists in `localStorage`.
- Righteous for display headings, Poppins for body and UI.
- Orange (`#FB923C` dark / `#EA580C` light) as primary, blue as accent.
- 8pt spacing, 10-16px radii, 4.5:1 text contrast.

## Testing

With the server running:

```bash
npm run smoke
```

It covers public pages, redirects, login, signup with a fresh workspace, every app page, form writes, event creation, the JSON API, 404s, and cleans up the workspace it creates. Expect `31/31 passed` (or more as tests are added).

## Demo script (3 minutes)

For a hackathon presentation:

1. **Landing** (`/`): "Every church admin runs on scattered spreadsheets and group chats. This is one calm workspace."
2. Click **Use the demo workspace** (or log in as Sarah Cruz).
3. **Dashboard**: point out the next events, the membership and attendance stats, and the right rail with announcements, dates and notes. Toggle the theme in the top bar.
4. **Calendar**: it opens on the month of the next event. Click a day with a dot to show the agenda; use the arrows to change months.
5. **Events**: open an event to show the volunteer roster and the timezone line. Add an event in PHT and show it appear on the calendar.
6. **Members**: search by group, open a profile, add a member.
7. **Announcements**: draft one, publish it, and show it on the dashboard rail.
8. **Tasks and notes**: complete a task, add a private note.
9. Close on the dashboard and mention the reset: `npm run reset` restores a clean demo in one command.

## Deploy on Vercel

No env vars are required. Import the GitHub repo in Vercel with the defaults (framework preset **Other**); either the repo root or `church-admin/` as the Root Directory works:

- **Repo root (default):** root `vercel.json` rewrites everything to root `api/index.js`, which re-exports this app. Root `package.json` carries the same `express`/`ejs` dependencies and an `engines` pin (`node >=22.13.0`).
- **`church-admin/` as Root Directory:** `church-admin/vercel.json` + `church-admin/api/index.js` do the same job locally.

Both configs include `views/**`, `public/**` and `server/db/schema.sql` in the function bundle (`includeFiles`), so EJS templates and static CSS/JS ship with the serverless function. There is no build step (`npm run build` is an explicit no-op for checkers expecting one). `GET /healthz` returns `{"ok":true,...}` for uptime checks.

**Data caveat:** Vercel's filesystem is read-only except `/tmp`, so on Vercel the SQLite database (`DB_FILE` unset) lives in `/tmp/bayanihan-church.db` and the demo workspace is reseeded automatically on cold start. That means created accounts, edits and sessions are **lost when the instance recycles** — fine for a public demo, not for real church records. For persistent production data, point `DB_FILE` at durable storage on a long-lived host or migrate the services in `server/services/` to an external database.

Verify locally before deploying: `npm test && npm run seed && npm start`, then `npm run smoke` in a second terminal (see Testing). `npx vercel build` also works from the repo root once the Vercel CLI is linked.

## Production mode

For real (non-demo) data, run with `APP_ENV=production`: demo seeding and the public demo login turn off, `SESSION_SECRET` (32+ chars) and a persistent `DB_FILE` become mandatory (the server refuses to start otherwise), passwords need 12+ characters, and request logging turns on. The one-command path is Docker with a persistent volume:

```bash
export SESSION_SECRET="$(openssl rand -hex 32)"
docker compose up -d --build
npm run backup   # manual SQLite snapshots
```

See [`../docs/production.md`](../docs/production.md) for the full guide, go-live checklist, and remaining limitations. The Vercel deployment stays in demo mode (ephemeral `/tmp` data).

## Notes and limitations

This is a hackathon demo, not production software.

- Authentication is real in structure (sessions, hashed passwords, per-instance failed-login throttling, POST-only logout) but has no email verification, password reset or CSRF tokens (state-changing forms rely on `SameSite=Lax` session cookies).
- Everyone in a workspace sees the same data; roles exist in the database but are not enforced.
- Notes are personal to the signed-in user; everything else is workspace-wide.
- SQLite is a single file and is not intended for concurrent production traffic.

## Team

The Concat Coders — FaithTech Metro Manila 2026.
