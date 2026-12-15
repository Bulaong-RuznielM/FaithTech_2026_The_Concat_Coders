# Routes and API reference

Base paths are mounted in `server/app.js`. "Auth" = a valid session cookie
required (`requireAuth` redirects to `/login?next=<path>` for pages).

## Public

| Method & path | Handler | Behavior |
|---|---|---|
| `GET /healthz` | app.js | `{"ok":true,"uptime":<s>}` — no DB, no auth |
| `GET /favicon.ico` | app.js | Inline SVG favicon, 1-day cache |
| `GET /css/*`, `GET /js/*` | express.static | Design system + browser scripts |
| `GET /` | routes/landing.js | Landing page; live member/event/volunteer counts from the demo workspace when seeded |
| `GET /login` | routes/auth.js | Login form; already-signed-in users redirect onward (validated `next`) |
| `POST /login` | routes/auth.js | Verifies credentials (dummy-hash timing equalization, failed-login throttle → 429). Success: session cookie + flash + redirect to validated `next` (default `/app`). Failure: 401 with error |
| `POST /demo-login` | routes/auth.js | One-click sign-in as the demo admin (`sarah@bayanihan.church`) |
| `GET /signup` | routes/auth.js | Create-workspace form |
| `POST /signup` | routes/auth.js | Validates fields (email shape, password ≥8, confirm match, unique email → 409), creates a seeded workspace via `createWorkspace`, signs in. Failures re-render the form (400/409/500) |
| `POST /logout` | routes/auth.js | Ends the session. **POST-only** — `GET /logout` is 404 |
| `POST /login-link` | routes/auth.js | Passwordless login: mails a one-time sign-in link; response is generic whether or not the account exists |
| `GET /login-link?token=` | routes/auth.js | Confirmation page naming the account (does not consume the token) |
| `POST /login-link/confirm` | routes/auth.js | Consumes the token and starts a session → `/app` |
| `GET /verify-email?token=` | routes/auth.js | Consumes a verification token (production signups), then → `/login` |
| `POST /resend-verification` | routes/auth.js | Re-mails the verification link (generic response, throttled) |
| `POST /forgot-password` | routes/auth.js | Mails a 1-hour reset link (generic response, throttled) |
| `GET /reset-password?token=` · `POST /reset-password` | routes/auth.js | Reset form; POST validates policy, consumes token, invalidates all sessions |
| `GET /accept-invite?token=` · `POST /accept-invite` | routes/auth.js | Invite acceptance: set name + password, auto-logs in |
| `GET /auth/google` · `GET /auth/google/callback` | routes/auth.js | Google OAuth (404 unless `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` set); errors redirect to `/login` with flash |

## Authenticated pages

| Method & path | Handler | Behavior |
|---|---|---|
| `GET /app` | routes/app.js | Dashboard: stats, next events, announcements rail, open-task count, quick notes |
| `GET /app/calendar` | routes/calendar.js | Month/week/day/agenda views; `view`, `date`, `type`, `room`, `status`, `conflicts=1` params. Invalid dates fall back to next event/today |
| `GET /app/events` | routes/events.js | Planning list; `scope` = upcoming/attention/drafts/past/all, plus `type`, `room`, `status`, `q` filters. Shows conflict counts (summary mode) |
| `GET /app/events/new` | routes/events.js | Create form; `type` and valid `date` query params preset values |
| `POST /app/events` | routes/events.js | Create event (422 with form errors on invalid date/time/title or blocking conflict without admin override; repeat = weekly/monthly creates a bounded series) |
| `GET /app/events/:id` | routes/events.js | Detail with `tab` = overview/team/planning/conflicts/history; 404 for foreign/missing ids |
| `GET /app/events/:id/edit` | routes/events.js | Edit form prefilled in PHT |
| `POST /app/events/:id` | routes/events.js | Update with the same validation/conflict rules |
| `POST /app/events/:id/status` | routes/events.js | `action` = approve/publish/cancel (reason)/complete (positive attendance)/draft |
| `POST /app/events/:id/roles` · `/roles/:roleId/delete` | routes/events.js | Add/remove needed roles |
| `POST /app/events/:id/assign` · `/assignments/:aid/status` · `/assignments/:aid/delete` | routes/events.js | Assign members (must belong to the workspace), change response status, remove |
| `POST /app/events/:id/checklist` · `/checklist/:cid/toggle` · `/checklist/:cid/delete` | routes/events.js | Checklist CRUD (due dates validated) |
| `POST /app/events/:id/schedule` · `/schedule/:sid/delete` | routes/events.js | Run-of-show entries (strict times) |
| `POST /app/events/:id/resources` · `/resources/:rid/status` · `/resources/:rid/delete` | routes/events.js | Resources with needed/ready status |

All planning sub-actions verify the event is in the caller's workspace and
404 otherwise; bogus child ids are harmless no-ops.

| Method & path | Handler | Behavior |
|---|---|---|
| `GET /app/members` | routes/members.js | Directory with `q` (escaped LIKE), `group`, `status` filters |
| `POST /app/members` | routes/members.js | Add member (name required → flash error redirect) |
| `GET /app/members/:id` | routes/members.js | Profile + serving history; 404 cross-workspace |
| `GET /app/announcements` | routes/announcements.js | List; `status=draft/published` filter |
| `POST /app/announcements` | routes/announcements.js | Create (fields capped; `status=published` publishes immediately) |
| `POST /app/announcements/:id/publish` · `/:id/delete` | routes/announcements.js | Workspace-scoped publish/delete |
| `GET /app/tasks` | routes/tasks.js | `show=open/done/all` |
| `POST /app/tasks` | routes/tasks.js | Create (unparseable due dates store null) |
| `POST /app/tasks/:id/toggle` | routes/tasks.js | Toggle done; redirects back via same-origin-checked Referer |
| `POST /app/tasks/:id/delete` | routes/tasks.js | Delete |
| `GET /app/notes` | routes/notes.js | Private notes (form post below) |
| `POST /app/notes` · `/app/notes/:id/delete` | routes/notes.js | Create/delete own notes only |

## JSON API (auth required, JSON errors)

| Method & path | Behavior |
|---|---|
| `GET /api/events?from=&to=` | `{count, events}` overlapping the range (defaults: now → +42d). Invalid dates → 400 `{"error":"from and to must be valid dates"}`; reversed ranges return an empty list |
| `POST /api/events/check` | Body `{title, starts_at, ends_at, setup_at?, teardown_at?, room_id?, expected_attendance?, status?, eventId?}` → `{conflicts:[…]}` (full findings incl. info). Missing starts/ends → 400; unparseable shapes degrade to `[]` |
| `GET /api/events/suggest-slots?room_id=&duration=&days=&from=` | `{slots:[{startsAt, endsAt, label}]}` — up to 3 free 08:00–21:00 PHT slots in the room, skipping bookings+buffers and past times. Bad/missing room → `[]` |
| `POST /api/notes` | `{body}` string → `201 {id, body}` (trimmed, capped 500 chars in the service). Empty/non-string body → 400 |
| `DELETE /api/notes/:id` | `{ok:true}` — deletes only the caller's own note; missing/non-numeric ids still return ok |

Unauthenticated `/api/*` requests get the same login redirect as pages
(302 to `/login?next=…`), not JSON — clients must hold a session cookie.

## Errors

- Unknown paths → 404 page (`views/pages/404.ejs`).
- Body-parser failures (invalid JSON → 400, >200kb → 413) and any thrown
  error → status from the error itself, JSON `{"error": …}` under `/api/*`,
  rendered error page elsewhere; messages are generic for 5xx unless
  `SHOW_ERRORS=1` (local debugging only).
- Form validation failures re-render the form with 422 (events) or the
  route's documented 400/401/409 codes — never a bare 500.
