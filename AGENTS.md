## Failure Log Rule

Log file: `FAILURES.txt` in the repo root. Append-only.

- Before running unfamiliar or previously failing commands, read `FAILURES.txt`.
- When a command fails or behaves unexpectedly: create the file if missing, then append:

---
Date: <YYYY-MM-DD HH:MM>
Model/Tool: <model name, OS, tool version>
Command: <exact command>
Output: <actual output or error>
Expected: <what should have happened>
---

- When a failure is solved, append a new entry: `FIXED: <date of original entry> - <solution>`.
- Do not log the same failure twice.
- Log facts only. Do not turn one failure into a general rule.
- Never delete, rename, truncate, or edit existing entries.