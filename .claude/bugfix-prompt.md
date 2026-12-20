# Bug-fix chat prompt (paste this at the top of a fix chat)

You are fixing one DiviTap bug. Read `docs/operations/bugfix-runbook.md` first and follow it exactly.

I will give you: a screenshot, a short description, and (if shown) the error ID `ERR-YYYY-MM-DD-XXXX`.

Do this in order:
1. Fill the triage checklist from the runbook. Pick a severity.
2. Reproduce it. Write a failing test first. If you cannot reproduce it, stop and tell me what you need.
3. Find the root cause (grep every caller), make the smallest fix.
4. Run lint, typecheck, unit tests and the affected Maestro flow (animations off). Report real results only.
5. Commit on `fix/<name>` with a conventional message, push, open a PR into `main`, and name the failing test in the PR.
6. Do not merge. Do not touch money math without a new test. Do not put amounts, merchants or user ids anywhere.
