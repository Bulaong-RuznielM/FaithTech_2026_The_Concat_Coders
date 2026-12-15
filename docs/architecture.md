# Architecture

## Layers

```
HTTP request
  │
  ├─ server/app.js          middleware, locals, routers, 404/error handlers
  │    ├─ routes/*.js       HTTP concerns only: parse, validate, redirect/render
  │    ├─ services/*.js     ALL SQL lives here, one file per domain,
  │    │                    every query filtered by workspace_id
  │    ├─ lib/               pure helpers: format, http, icons, recurrence,
  │    │                     event-templates, conflicts (in services/)
  │    ├─ auth/              sessions (DB-backed) + scrypt password hashing
  │    └─ db/                connection lifecycle, schema.sql, demo seeding
  ├─ views/                  EJS layouts (base/auth shells) + pages + partials
  └─ public/                 CSS design system + small vanilla-JS behaviors
```

Dependency rule: routes → services → db; routes → lib/auth for helpers.
Pages never query the database. Services never render or redirect.

## Request lifecycle (server/app.js)

1. **Security headers** on every response (`Content-Security-Policy`
   allowing only self + Google Fonts, `X-Frame-Options: DENY`,
   `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`,
   restrictive `Permissions-Policy`); `x-powered-by` is disabled.
2. **Static files** from `public/` via `express.static` (1h cache in
   production). Body parsers run next with a 200kb limit — their errors
   (invalid JSON, oversized body) jump straight to the error handler, which
   is why it defaults its own template locals.
3. **`GET /healthz` and `GET /favicon.ico`** short-circuit before auth/DB.
4. **`attachUser`** resolves the `sid` cookie against the `sessions` table
   (joining users + workspaces); expired sessions are deleted on sight.
5. **Template locals**: `churchName` (workspace name when signed in),
   `icon`, `fmt`, `initials`, `currentPath`, and the one-shot `flash`
   message read from (and cleared in) a cookie.
6. **Boot-once seeding**: on the first request of each process the app
   ensures the demo workspace exists and extends recurring series. Locally
   `require.main` also does this before `listen`; on Vercel cold starts only
   this middleware runs, which is what makes the serverless entries work.
7. **Routers**: public landing/auth at `/`; everything under `/app` and
   `/api` sits behind `requireAuth`, which redirects browsers to
   `/login?next=…` (a validated local path — see `safeNext`).
8. **404 handler** renders `pages/404`; the **error handler** derives the
   status from `err.status` (400–599, else 500), returns JSON for `/api/*`,
   and falls back to plain text if rendering the error page itself fails.

## Authentication and sessions

- Passwords: scrypt (`N=16384`, 64-byte key, 16-byte random salt), stored as
  `scrypt$N$salt$hash`; verification uses `crypto.timingSafeEqual` and never
  throws on malformed input (`server/auth/password.js`).
- Login with an unknown email still runs scrypt against a dummy hash, so
  response timing doesn't reveal whether an account exists. Failed attempts
  are throttled in memory (10 per 15 min per IP+email → HTTP 429); a
  successful login clears the counter. On serverless this is per-instance.
- Sessions: by default 32 random bytes, hex-encoded, stored in `sessions`
  with an expiry (`SESSION_HOURS`, default 12). When `SESSION_SECRET` is set
  (recommended on Vercel), the cookie instead carries a signed stateless
  token `userId.expiryMs.hmac-sha256` — any serverless instance sharing the
  secret can validate it, which matters because each Vercel instance has its
  own `/tmp` database and DB-backed sessions minted on one instance are
  invisible to another. Old DB tokens still validate as a fallback in
  stateless mode. Cookie `sid` is `HttpOnly`, `SameSite=Lax`, and `Secure`
  whenever `NODE_ENV=production`. Boot-time demo seeding runs before session
  resolution so a first hit on a fresh instance finds the token's user.
- Logout is **POST-only** (a GET logout would be login-CSRF via top-level
  navigation, which `SameSite=Lax` still sends cookies on).
- **Passwordless email login**: `POST /login-link` mails a one-time link
  (15-min, single-use, hashed at rest, throttled, generic response for
  unknown/unverified accounts). Opening the link only *peeks* at the token
  and shows a confirmation page naming the account; the confirm POST
  consumes it and starts the session — email-scanner prefetching therefore
  can't burn or misuse the link.
- **Google sign-in** (optional, env-gated): standard authorization-code
  flow with a state cookie; Google-verified emails either sign in to the
  matching account or provision a new workspace (empty in production).
- Open-redirect guards: `safeNext()` accepts only local paths (rejects
  `//host`, backslashes, control chars); the task-toggle Referer redirect
  uses `safeSameOriginPath()` which compares hosts before using a path.

## Time model

- **Stored:** ISO-8601 UTC strings everywhere in the DB.
- **Entered/displayed:** Asia/Manila (PHT, fixed UTC+8, no DST). The server
  parses form date+time as `+08:00` and renders with cached
  `Intl.DateTimeFormat` instances in `server/lib/format.js`.
- **Browser:** elements marked `data-utc` are rewritten to the viewer's
  local zone by `public/js/timezone.js`; with JS off, Manila time shows.

## Recurring series

`event_series` holds the rule (weekly weekday, or monthly nth weekday,
start/end PHT times, `until`). `server/services/series.js` *materializes*
occurrences into real `events` rows, idempotently, via the partial unique
index `UNIQUE(series_id, occurrence_date)`. Occurrence expansion math lives
in `server/lib/recurrence.js` (pure UTC arithmetic on PHT date keys, capped
at 5000 occurrences per expansion). The event form bounds a new series to
~6 months of materialization (and defaults `until` to +84 days);
`extendUpcoming` rolls materialization to today+84d on each boot.
Each materialized event gets its type's template roles/checklist
(`server/lib/event-templates.js`).

## Conflicts engine (server/services/conflicts.js)

Read-only checks used by the event form, event detail, lists, and calendar:

| Type | Severity | Rule |
|---|---|---|
| `room` | block | Effective windows overlap: `[setup_at, teardown_at]` (falling back to start/end) padded by the room's `buffer_min` on both sides |
| `capacity` | warn | Expected attendance exceeds room capacity |
| `volunteer` | warn | A member assigned here is also assigned to an overlapping event |
| `roles` | info | Within 7 days: role still needs confirmed volunteers |
| `checklist` | info | Within 7 days: overdue checklist items exist |

Blocking room conflicts prevent saving unless an **admin** checks the
override box, which records a `conflict-override` entry in `event_history`.
List/calendar callers pass `summaryOnly: true` to skip the roles/checklist
queries (they only display the non-info count). Room and slot queries are
time-bounded in SQL; the volunteer check is a single join query. All of this
is covered by `scripts/engine-test.js` (run via `npm test`).

## Rendering

EJS with two shells: `layouts/base_start/end` (app chrome: sidebar, topbar,
theme toggle, flash) and `layouts/auth_start/end` (landing/auth pages), plus
`partials/sidebar`, `partials/rail` (dashboard right rail), and
`partials/flash`. Raw output (`<%- %>`) is used only for `include()` and the
hardcoded `icon()` SVG set. In production the view cache is enabled.

## Vercel topology

```
repo root ─ vercel.json ─ rewrite /(.*) ─► api/index.js ─► church-admin/server/app.js
church-admin/ ─ vercel.json ─ rewrite /(.*) ─► api/index.js ─► server/app.js
```

Both `vercel.json` files set `outputDirectory: "public"` (root has a
`public/.gitkeep` placeholder; CLI-created projects otherwise fail the
build) and `functions.api/index.js.includeFiles` bundles `views/**`,
`public/**`, and `server/db/schema.sql` into the function — NFT tracing
cannot discover EJS includes on its own. Static assets under a real
`public/` output are also served directly when present (church-admin mode).
The SQLite file resolves to `/tmp/bayanihan-church.db` on Vercel
(ephemeral; reseeded on cold start — see operations.md) or `DB_FILE` if set.
Verified locally by cold-start simulation and `@vercel/nft` tracing
(~6.1 MB bundle, limit 250 MB); production is deployed and live-verified.

## Background/manual processes

- `npm run seed` — seed only if the demo workspace is missing.
- `npm run reset` — rebuild demo workspace with fresh dates (others kept).
- `npm run host` — LAN hosting helper for venue demos (scripts/host.js).
- `npm run smoke` — route smoke test against a running server.
- `npm test` — engine tests (recurrence + conflicts, in-memory DB).
