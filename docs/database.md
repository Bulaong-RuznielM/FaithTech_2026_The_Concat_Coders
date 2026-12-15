# Database

SQLite via Node's built-in `node:sqlite` (`DatabaseSync`) — no native
modules, no drivers. One cached connection per process (`server/db/index.js`).
Schema source of truth: `server/db/schema.sql`, applied on every boot
(`CREATE TABLE IF NOT EXISTS` + indexes), so deploys never run manual
migrations.

## Connection behavior

- `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`.
- Opens `config.dbFile`; if that fails (read-only filesystem), falls back to
  `os.tmpdir()/bayanihan-church.db`. On Vercel the tmp path is the default.
- Deletes expired sessions at open.
- `tx(fn)` runs `fn` inside `BEGIN`/`COMMIT`, rolling back on any throw —
  used by workspace creation and demo reset so partial seeds never persist.

## Migrations

Two layers run in `getDb()` on every boot, both idempotent:

1. **`preMigrate`** (before schema): adds any missing planning-overhaul
   columns to an older `events` table (`ALTER TABLE … ADD COLUMN`), so the
   schema's indexes on the new columns can be created.
2. **`postMigrate`** (after schema): backfills default rooms per workspace,
   `room_id` from the legacy room-name column, `event_type ← category`,
   legacy statuses (`upcoming→published`, `past→completed`), `updated_at`,
   and copies legacy `event_volunteers` into `event_assignments`.

## Tables

Tenant tables all carry `workspace_id` (FK → `workspaces`, cascade delete).
Every service query filters on it — this is the isolation boundary.

| Table | Purpose | Key columns / notes |
|---|---|---|
| `workspaces` | One church workspace (tenant) | `id`, `name` |
| `users` | Accounts | `workspace_id`, unique case-insensitive `email`, scrypt `password_hash`, `role` (default `admin`) |
| `sessions` | Login sessions | PK `id` (hex cookie value), `user_id`, `expires_at` |
| `members` | Directory people | `name`, `email`, `phone`, `role`, `group_name`, `status` (active/inactive) |
| `rooms` | Bookable rooms | `name` unique per workspace, `capacity`, `buffer_min`, `active` |
| `event_series` | Recurrence rules | `freq` (weekly/monthly), `weekday`, `monthly_nth`, PHT `start_time`/`end_time`, `starts_on`, `until`, setup/teardown minutes |
| `events` | Concrete occurrences (series are materialized into rows) | UTC `starts_at`/`ends_at`/`setup_at`/`teardown_at`, `status` (draft/pending/approved/published/completed/cancelled), `room_id`, `series_id` + `occurrence_date`, capacity/attendance/registration fields, `created_by` |
| `event_roles` | Needed volunteers per role | unique `(event_id, role_name)`, `needed_count` |
| `event_assignments` | People assigned to roles | unique `(event_id, member_id, role_name)`, `status` (invited/confirmed/declined), `is_lead` |
| `event_checklist` | Planning checklist items | `due_at`, `assignee_member_id`, `done`, `template_key` |
| `event_schedule` | Run-of-show entries | `start_at`/`end_at`, `owner_member_id` |
| `event_resources` | Needed items | `quantity`, `status` (needed/ready) |
| `event_history` | Audit trail per event | `action`, `meta_json` (e.g. conflict overrides) |
| `event_volunteers` | Legacy volunteer links | Kept for old DBs; migrated into assignments at boot, still read by member serving-history |
| `announcements` | Workspace announcements | `status` (draft/published), `pinned`, `published_at` |
| `tasks` | Follow-up tasks | `done`, `priority` (low/normal/high), `due_at` |
| `notes` | **Per-user** private notes | Filters by `workspace_id` **and** `user_id` |

## Indexes

Workspace-first composites for members, rooms, events (by start and by
status+start), announcements, tasks, and notes-per-user; event-child indexes
by event/assignment/checklist/schedule/history; `idx_events_room
(room_id, starts_at)` for conflict scans; sessions by expiry. The critical
one is the partial unique index
`UNIQUE(series_id, occurrence_date) WHERE series_id IS NOT NULL`, which makes
series materialization idempotent.

## Seeding (`server/db/seed.js`)

- `resetDemo()` deletes the demo workspace (by demo email) and recreates it
  in one transaction: Sarah Cruz admin, 40 members, 5 rooms, 4 series
  (Sunday Service, Youth Night, Prayer Meeting, monthly Leaders Meeting)
  materialized from −28d to +56d relative to today in PHT, assignments for
  the next four Sundays / three Youth Nights, five one-off events, a
  3-day retreat, one deliberate room double-booking, 8 announcements,
  14 tasks, 6 notes.
- `createWorkspace({churchName, name, email, password})` does the same for a
  fresh signup — inside `tx()`, so a failed seed leaves no half-workspace.
- Dates are generated relative to "today" (PHT), so the demo always has
  upcoming content. `npm run seed` is a no-op when the demo user exists;
  `npm run reset` forces a rebuild (other workspaces are untouched).
- On Vercel, `data/` is unavailable: the DB lives in `/tmp` and the demo is
  reseeded automatically on cold start (see architecture.md). Signups and
  edits survive only as long as that function instance stays warm.

## Query conventions

- All SQL is parameterized (`?` placeholders). The few interpolated SQL
  fragments are compile-time constants (column lists, fixed `WHERE` clause
  pieces, `ASC`/`DESC` from a ternary) — never user input.
- Search (`q`) escapes `\`, `%`, `_` and uses `ESCAPE '\'`, so `%` searches
  literally instead of matching everything.
- List endpoints cap results (events 150; members/announcements/tasks/notes
  500) to keep pathological workspaces from rendering unbounded pages.
