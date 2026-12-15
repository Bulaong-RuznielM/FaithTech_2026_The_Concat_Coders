# Bayanihan Church Admin — Code Documentation

Complete documentation for the codebase in this repository. The application
itself lives in [`church-admin/`](../church-admin); everything else at the
repo root (deck assets, context brief, Vercel plumbing) is listed in
[file-index.md](./file-index.md).

## Read in this order

| # | Document | What it covers |
|---|---|---|
| 1 | [architecture.md](./architecture.md) | System shape, request lifecycle, layers, auth/session model, time model, recurring series, conflicts engine, Vercel topology |
| 2 | [routes-and-api.md](./routes-and-api.md) | Every HTTP route: method, path, auth, inputs, behavior |
| 3 | [database.md](./database.md) | SQLite schema table-by-table, indexes, migrations, workspace isolation, seeding |
| 4 | [configuration.md](./configuration.md) | Every environment variable, resolution order, `NODE_ENV` effects |
| 5 | [file-index.md](./file-index.md) | Every source file: purpose and key exports |
| 6 | [operations.md](./operations.md) | Run/test/deploy commands, troubleshooting, known limitations |
| 7 | [production.md](./production.md) | Production mode vs demo mode, Docker deployment, backups, go-live checklist |

## The system in one paragraph

A server-rendered Express 4 + EJS app (no build step, no frontend framework)
backed by SQLite via Node's built-in `node:sqlite`. Routes call services
(all SQL lives in `server/services/`, always filtered by `workspace_id`),
services call the single cached DB connection in `server/db/`, and pages are
EJS templates under `views/` using the design tokens in `public/css/`.
Authentication is cookie sessions stored in the database with scrypt-hashed
passwords. Event times are stored in UTC, entered and displayed in Manila
time (PHT, UTC+8), and converted to the viewer's timezone in the browser.
On Vercel the same Express app is exported from `api/index.js` as a
serverless function and the SQLite file lives in `/tmp` (ephemeral demo data,
reseeded on cold start).

## Conventions used throughout the code

- **Workspace isolation is the core invariant.** Every tenant table has a
  `workspace_id`; every service query filters on it. Notes additionally
  filter by `user_id`. Planning mutations verify the parent event belongs
  to the workspace before writing child rows.
- **Dates are validated for realness, not just shape.** `fmt.isValidDayKey`
  (in `server/lib/format.js`) rejects impossible dates like `2026-02-30`;
  times must match `HH:MM` in 00:00–23:59. Invalid input produces a 422
  form error or a safe fallback — never a 500.
- **Errors never leak stacks.** The error handler in `server/app.js` maps
  body-parser failures to their real status (400/413), returns JSON for
  `/api/*`, and renders a plain error page otherwise.
- **User text is always escaped** (`<%= %>` in EJS, `textContent` in JS).
  Raw `<%- %>` output is reserved for `icon()` SVG and `include()` calls.

The pre-existing team docs remain authoritative for product/demo material:
[`../README.md`](../README.md) (repo overview) and
[`../church-admin/README.md`](../church-admin/README.md) (quick start, demo
script, venue hosting). `SIM.md` at the repo root is the append-only failure
log described in `AGENTS.md`.
