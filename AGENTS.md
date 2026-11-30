# AGENTS.md

## SIM Rule (Self-Improvement Memory)

Memory file: `SIM.md` in the repo root. Shared by all models. Append-only.

- After a failure, search `SIM.md` for the same command, tool, or problem before changing anything. Read only matching entries, not the whole file.
- Do not remove or weaken anything an earlier entry added without reading why it was added.
- When a command fails or behaves unexpectedly, create `SIM.md` if missing, then append an entry in this format (wrap Command and Output in code fences):

---
Date: <YYYY-MM-DD HH:MM>
Problem: <short recurring-problem name>
Model/Domain: <exact model ID, e.g. the OpenRouter model slug, plus OS/tool and task area>
Command: <exact command>
Output: <actual output or error>
Expected: <what should have happened>
Root cause: <cause, or "unknown">
Fix tried + why: <what you changed and the reasoning>
Predicted outcome: <what you expect the fix to do>
Observed outcome: <worked / failed / not tested>
Supersedes: <date of the older entry this replaces, or "none">
---

- A new attempt with a different fix is a new entry. Skip it only if the same failure with the same fix is already logged.
- Log facts (commands, outputs, results), not general advice.
- Never delete, rename, truncate, or edit existing entries.