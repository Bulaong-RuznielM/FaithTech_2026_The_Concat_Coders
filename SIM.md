# SIM (Self-Improvement Memory)

Append-only failure log shared by all models. Rule and entry format: see `AGENTS.md`.
Never delete, rename, truncate, or edit existing entries.

## Entries
---
Date: 2026-11-30 12:40
Problem: Node SyntaxError - duplicate declaration of `next` in Express middleware
Model/Domain: DeepSeek V4.1 Flash 1017 / Windows 11, node v26.13.1, Express 4, church-admin app
Command: `node server/app.js` (from church-admin/)
Output: `server/auth/index.js:54 SyntaxError: Identifier 'next' has already been declared`
Expected: Server starts on http://localhost:3000
Root cause: requireAuth(req, res, next) declared `const next = encodeURIComponent(...)`, shadowing the Express `next` parameter in the same scope.
Fix tried + why: Renamed the local variable to `target`; the Express callback name stays `next`.
Predicted outcome: Module loads and the server starts.
Observed outcome: worked
Supersedes: none
---

---
Date: 2026-11-30 14:05
Problem: EJS include path 500 on auth pages
Model/Domain: DeepSeek V4.1 Flash 1017 / Windows 11, node v26.13.1, Express 4 + EJS, church-admin
Command: `curl http://localhost:3000/login` (and /signup)
Output: `500`; server log `Could not find the include file "partials/flash"` at views/pages/login.ejs:3
Expected: Login and signup render the flash partial
Root cause: Include paths are relative to the current template; pages/* must use `../layouts/partials/flash`.
Fix tried + why: Changed both includes to `../layouts/partials/flash`.
Predicted outcome: Both pages render 200.
Observed outcome: worked
Supersedes: none
---

---
Date: 2026-11-30 14:25
Problem: Smoke test hardcoded entity IDs after reseed
Model/Domain: DeepSeek V4.1 Flash 1017 / Windows 11, node v26.13.1, church-admin smoke test
Command: `npm run smoke`
Output: `FAIL 404 GET /app/events/1`, `FAIL 404 GET /app/members/1`, `29/31 passed`
Expected: 31/31 passed
Root cause: `npm run reset` recreates the demo workspace with new AUTOINCREMENT ids; the smoke test requested literal `/1` rows.
Fix tried + why: Resolve the demo workspace's first event and member ids from SQLite at smoke start and request those.
Predicted outcome: All route checks pass regardless of id numbering.
Observed outcome: worked (31/31)
Supersedes: none
---

---
Date: 2026-11-30 14:45
Problem: Stale Express process after a route-local rename
Model/Domain: DeepSeek V4.1 Flash 1017 / Windows 11, node v26.13.1, Express 4 + EJS
Command: `npm run smoke` against a server started before the `scope` -> `listScope` change
Output: `29/31 passed`; `FAIL 500 GET /app/events`, `FAIL 500 GET /app/events?scope=past`; page error `listScope is not defined` at views/pages/events.ejs:44
Expected: 31/31 passed and the events page renders
Root cause: `node server/app.js` was started before the route change; EJS re-read templates from disk but the in-memory route still passed the old `scope` local.
Fix tried + why: Restarted the server so the route and template agreed; no code change was needed.
Predicted outcome: Events page and smoke pass.
Observed outcome: worked (31/31)
Supersedes: none
---

---
Date: 2026-11-30 15:05
Problem: Background shell returned Shell.NotFoundError after git push
Model/Domain: DeepSeek V4.1 Flash 1017 / Windows 11, git 2.56.1, OpenCode background shell
Command: `git push origin main` (started as a background shell)
Output: `Shell.NotFoundError`
Expected: git push output on success, or an authentication error
Root cause: unknown; the background shell session was lost, but the push itself completed.
Fix tried + why: Re-ran `git push origin main` in a foreground shell; it reported `Everything up-to-date`, and `git status -sb` showed `## main...origin/main` with no ahead/behind.
Predicted outcome: Confirm the commit exists on origin/main.
Observed outcome: worked (already up to date)
Supersedes: none
---
