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

---
Date: 2026-11-30 18:40
Problem: PowerPoint COM PDF export rejected by ExportAsFixedFormat signature
Model/Domain: DeepSeek V4.1 Flash 1017 / Windows 11, PowerPoint 16 COM via PowerShell, deck build
Command: `$pres.ExportAsFixedFormat($pdf, 2)` (ppSaveAsPDF enum passed as int)
Output: `Exception setting "ExportAsFixedFormat": Cannot convert the "2" value of type "int" to type "Object".`
Expected: a PDF written to C:\Users\Admin\Desktop\Bayanihan_Church_Admin_FaithTech2026.pdf
Root cause: the COM method expects an Object-typed FixedFormatType argument and PowerShell's late binding refused the raw Int32.
Fix tried + why: Switched to `$pres.SaveAs($pdf, 32)` (ppSaveAsPDF = 32), which takes a plain int.
Predicted outcome: Deck exported to PDF in one call.
Observed outcome: worked (1,426,731-byte, 14-page PDF)
Supersedes: none
---

---
Date: 2026-11-30 18:45
Problem: pptxgenjs text boxes all rendered at the same origin (title, subtitle and team overlapped)
Model/Domain: DeepSeek V4.1 Flash 1017 / Windows 11, pptxgenjs 4.0.1, deck build
Command: `node build.js` then open the .pptx in PowerPoint and export slides to PNG
Output: Every text box on slide 1 drawn at x=0.72in y=1in; lines printed on top of each other
Expected: each addText call placed at its own x/y/w/h
Root cause: a local wrapper built its options object from hard-coded defaults and never copied o.x/o.y/o.w/o.h, so every call inherited the default position.
Fix tried + why: Defaulted each coordinate with `o.x === undefined ? 0.72 : o.x` (etc.) so passed coordinates win.
Predicted outcome: Text lands at the intended coordinates.
Observed outcome: worked
Supersedes: none
---
