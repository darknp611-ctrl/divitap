# Decisions

### DEC-001 — Reference folder is design/reference/ (singular)
- **Why:** the master prompt says `design/references/`; the repo and earlier PRs use `design/reference/`.
- **Alternatives:** create `design/references/` and move files (rejected: renames are forbidden).
- **Reverse:** none needed.

### DEC-002 — Integration branch based on docs/adaptive-levels, PR #16 commit cherry-picked
- **Why:** STATE.json, LEVELS.json and the resume pointer live on `docs/adaptive-levels`; PR #16 holds fixes the user asked for and W1 device checks need them. The user must still merge both PRs.
- **Alternatives:** branch from main and re-create the files.
- **Reverse:** `git rebase --onto main`, drop the two bases.

### DEC-003 — No plugin installs
- **Why:** all six roles were already installed in the session.
- **Reverse:** none.

### DEC-W2-1 — Debt payments are income-kind personal entries
- **Why:** reuses the append-only entries table, sync path, export and delete; no new ledger. A payment is a NEW entry (category "Debt payment"), never an edit.
- **Alternatives:** a separate settlements table (more migrations, export and delete code).
- **Reverse:** add a table and migrate entries with category "Debt payment".

### DEC-W2-2 — Capture routing tracked in `local_capture_routes`, not on the capture
- **Why:** native captures come from the Kotlin inbox, which this workstream may not change. Waiting list = captures with decision PERSONAL and no route row; Confirm appends the entry (idempotency key from the capture id, so it cannot double-count). Unreviewed captures never appear.
- **Alternatives:** a `profile_id` column on `local_capture_inbox` (misses native captures).
- **Reverse:** drop the table.

### DEC-W2-3 — Settle sheet is inline, category picker stays visible
- **Why:** no Modal dependency in the existing screen and Maestro flows use `personal-category-*` chips, which must stay visible. The auto button sets the category instead of opening a hidden picker.
- **Reverse:** wrap in a Modal / collapse the chips.

### DEC-W2-4 — `suggestCategory` is separate from `detectCategory`
- **Why:** the task asked for a pure core helper returning the Personal screen's category labels; the mobile `detectCategory` uses a different category set (Add Expense).
- **Reverse:** merge both keyword tables later.
