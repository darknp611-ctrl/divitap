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
