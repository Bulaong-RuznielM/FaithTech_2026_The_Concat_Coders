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

---
Date: 2026-12-15 16:24
Problem: Error handler crashed on body-parser errors (churchName is not defined, stack leaked)
Model/Domain: opencode/muse-ember-1.1-free / Windows 11, node v24.12.0, Express 4 + EJS, church-admin Vercel audit
Command: `curl -X POST -H "Content-Type: application/json" --data "{bad json" http://localhost:3000/api/notes` (also oversized urlencoded body)
Output: `500` Express default error page leaking a stack trace ending `ReferenceError: ... error.ejs:6 churchName is not defined at server/app.js:50`
Expected: `400` for invalid JSON / `413` for oversized bodies, rendered error page or JSON for /api routes, no stack trace
Root cause: express.urlencoded/express.json run before the middleware that sets res.locals.churchName/user, so parser errors reached the error handler without those locals; the handler also always used status 500 and rendered without a fallback.
Fix tried + why: Error handler now derives status from err.status (400-599 else 500), defaults churchName/user locals, returns JSON for req.path starting /api/, and renders via callback with a plain-text fallback if rendering itself fails.
Predicted outcome: Parser errors return 400/413 with a clean page/JSON body and no leaked stack.
Observed outcome: worked (probe: invalid JSON 400 JSON error, oversized body 413, page-route invalid JSON 400 rendered "Something went wrong")
Supersedes: none
---

---
Date: 2026-12-15 16:24
Problem: npm.ps1 blocked by PowerShell execution policy on this machine
Model/Domain: opencode/muse-ember-1.1-free / Windows 11, PowerShell, node v24.12.0, church-admin install
Command: `npm --version` (bare npm in PowerShell)
Output: `File C:\Program Files\nodejs\npm.ps1 cannot be loaded because running scripts is disabled on this system. ... UnauthorizedAccess`
Expected: npm version prints and `npm install` runs
Root cause: PowerShell ExecutionPolicy blocks the npm.ps1 shim; npm.cmd is unaffected.
Fix tried + why: Used `npm.cmd` for every npm invocation in PowerShell sessions (does not change the machine execution policy).
Predicted outcome: Install/run scripts work without altering system policy.
Observed outcome: worked (npm.cmd install/run used throughout the audit)
Supersedes: none
---

---
Date: 2026-12-15 16:24
Problem: `vercel build` cannot run locally without a Vercel login
Model/Domain: opencode/muse-ember-1.1-free / Windows 11, Vercel CLI 69.2.0, church-admin Vercel verification
Command: `npx.cmd -y vercel build --yes`
Output: `{"status":"error","reason":"login_required","message":"The saved login is not valid or has expired."}` (exit 1)
Expected: Local production build in .vercel/output to inspect function tracing (includeFiles)
Root cause: No valid Vercel CLI login/token on this machine; build requires account auth.
Fix tried + why: Verified locally by simulating serverless cold starts instead: fresh processes requiring root api/index.js and church-admin/api/index.js with VERCEL=1, NODE_ENV=production and the /tmp DB deleted between runs (including root entry with church-admin/node_modules removed to simulate a root-only Vercel install), exercising healthz/landing/static/demo-login/dashboard/api. Also submitted the pushed repo to the Preflight static checker afterwards.
Predicted outcome: Cold-start seed, /tmp DB, views and static serving work through both entries; real `vercel build` still needs the account holder's `vercel login`.
Observed outcome: worked for the simulation (all checks pass on both entries); `vercel build` itself not tested (login required)
Supersedes: none
---

---
Date: 2026-12-15 16:31
Problem: `vercel dev --local` builder install fails with EPERM symlink on Windows
Model/Domain: opencode/muse-ember-1.1-free / Windows 11, Vercel CLI 69.2.0 (npx), church-admin Vercel verification
Command: `npx.cmd -y vercel dev --local --port 3103` (repo root)
Output: `WARNING! Running dev server in local mode without a project setup` then repeated `Error: EPERM: operation not permitted, symlink '...~npm~@emnapi+core...` into `C:\Users\ascen\AppData\Local\com.vercel.cli\Cache\builders-vlt\...`; process exited, nothing listened on 3103
Expected: Local serverless dev server applying vercel.json rewrites -> api/index.js -> Express app
Root cause: Creating symlinks for cached builders needs Windows Developer Mode or an elevated/admin token; this shell has neither. The --local mode itself needs no login.
Fix tried + why: Did not change system settings. Substituted the strongest no-privilege local proofs: (1) cold-start simulation processes requiring both api/index.js entries with VERCEL=1/NODE_ENV=production and a deleted /tmp DB; (2) @vercel/nft nodeFileTrace from both entries asserting express/ejs/schema.sql traced, bundle ~6.1MB, and includeFiles globs (minimatch) covering all 22 view + 8 public files the trace misses from the root entry; (3) relevant-parts validation of both vercel.json files against https://openapi.vercel.sh/vercel.json (full compile blocked: upstream schema mixes draft-04 with newer exclusiveMinimum/items forms and fails Ajv draft-04, draft-07 and 2020-12 alike).
Predicted outcome: Simulation + NFT coverage proves the rewrite/function/views/static/DB chain that `vercel dev --local` would exercise, minus Vercel's own builder packaging.
Observed outcome: worked (simulation all-pass on both entries; NFT trace all-pass; schema-relevant checks pass). `vercel dev --local` itself not tested beyond startup (EPERM).
Supersedes: none
---

---
Date: 2026-12-15 16:38
Problem: `vercel deploy --temporary` unavailable, then invalid auto project name, then missing `public` output directory
Model/Domain: opencode/muse-ember-1.1-free / Windows 11, Vercel CLI 69.2.0, repo-root production deploy
Command: `npx.cmd -y vercel deploy --temporary`, then `npx.cmd -y vercel deploy --prod --yes --project bayanihan-church-admin --verify --create-if-missing`
Output: `Temporary deployments aren't available for this attempt. Log in to continue.` -> device login completed (`Success! Logged in.`, console scope restored) -> `Project names can be up to 100 characters long and must be lowercase... cannot contain the sequence '---'. (400)`; retry built remotely then failed `No Output Directory named "public" found after the Build completed.`
Expected: `--temporary` to give a no-account ephemeral deployment URL
Root cause: Temporary deployments refused this attempt and the CLI fell back to its login flow; the auto-generated project name was invalid; the CLI-created project (no framework detected) defaulted to expecting a `public` output directory, but the app's assets live in `church-admin/public` and the root project has no `public/`.
Fix tried + why: After the completed login, deployed with an explicit valid `--project bayanihan-church-admin --create-if-missing`; added `"outputDirectory": "public"` to both vercel.json files (the CLI error's own suggested remedy) plus a root `public/.gitkeep` placeholder so the output directory exists while real assets stay bundled via functions.includeFiles and served by Express.
Predicted outcome: Build finds `public`, catch-all rewrite still routes everything to the function, production URL serves the app.
Observed outcome: worked. Production deployment READY and aliased to https://bayanihan-church-admin.vercel.app (`--verify` 200, title "Bayanihan Bible Church"); unauthenticated live check passed healthz/landing/CSS/demo-login/dashboard/calendar/API, and /church-admin/server/app.js, /server/app.js, /package.json all 404 (no source exposure from outputDirectory=public).
Supersedes: none
---

---
Date: 2026-12-15 16:41
Problem: `vercel git connect` rejected: GitHub Login Connection required first
Model/Domain: opencode/muse-ember-1.1-free / Windows 11, Vercel CLI 69.2.0, deploy-on-push setup
Command: `npx.cmd -y vercel git connect --project bayanihan-church-admin --yes https://github.com/Bulaong-RuznielM/FaithTech_2026_The_Concat_Coders.git`
Output: `Error: Failed to link Bulaong-RuznielM/FaithTech_2026_The_Concat_Coders. You need to add a Login Connection to your GitHub account first. (400)`
Expected: Project linked to the GitHub repo so pushes to main auto-deploy to production
Root cause: The Vercel account's CLI device login is not a GitHub login connection; linking a repo requires an OAuth Login Connection (and possibly Vercel GitHub App installation approval by the repo owner), which only the account holder can authorize in a browser.
Fix tried + why: Opened https://vercel.com/pachogiromkenjivercel-7422/bayanihan-church-admin/settings/git in the in-app browser for the user to complete (Continue with GitHub / add Login Connection, then Connect Git Repository); CLI connect can be re-run afterwards with the same command.
Predicted outcome: After the GitHub Login Connection exists, git connect succeeds and pushes to main deploy to production automatically (branches/PRs get previews).
Observed outcome: not tested (awaiting user's browser authorization)
Supersedes: none
---

---
Date: 2026-12-15 17:16
Problem: Intermittent post-login bounce to /login on Vercel (DB sessions are per-instance)
Model/Domain: opencode/muse-ember-1.1-free / Windows 11 + Vercel production, Express 4 + node:sqlite church-admin
Command: live verification script against https://bayanihan-church-admin.vercel.app (POST /demo-login, then GET /app with the returned cookie)
Output: `FAIL dashboard 302` on one run (later requests in the same run passed 200); earlier identical run passed all steps
Expected: Session cookie minted at login is accepted by every following request
Root cause: DB-backed sessions live in each serverless instance's own /tmp SQLite file. When consecutive requests land on different instances, the instance that received /app has no such session (and possibly not even the demo user) in its DB, so requireAuth redirected to /login. Intermittent because warm-instance routing usually reuses the same instance.
Fix tried + why: Added signed stateless session tokens active only when SESSION_SECRET is set (`userId.expiryMs.hmac-sha256`, constant-time verified, expiry embedded; no secret = existing DB sessions, never a default secret). Also moved boot-once demo seeding before attachUser so a first hit on a fresh instance finds the token's (demo) user seeded. Set a random SESSION_SECRET in the Vercel Production environment and redeployed.
Predicted outcome: Demo-login sessions validate on any instance (fresh instances seed demo admin as user 1), eliminating the bounce for the demo path; signup-created data remains per-instance ephemeral on Vercel (documented limitation).
Observed outcome: worked locally in both modes (default DB mode smoke 31/31; stateless mode: token shape ok, repeated /app 200, tampered/forged/expired tokens 302 to /login, signup flow ok, smoke 31/31). Production re-verified after redeploy.
Supersedes: none
---
