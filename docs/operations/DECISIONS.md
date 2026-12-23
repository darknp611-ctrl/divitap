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
### DEC-004 — Sub-PRs are not merged, so the final draft PR to main stays small
- **Why:** the master prompt forbids merging any PR, and workstream PRs target `feat/autonomous-run`. Until you merge them, the integration branch has only the run docs and PR #16's commit.
- **Alternatives:** merging sub-branches locally (rejected: it defeats per-PR review).
- **Reverse:** merge the sub-PRs in order W7, W6, W5, W4, W8, W2, W1, then the draft PR carries everything.

### DEC-005 — Device testing builds from a local, unpushed merge branch
- **Why:** each workstream lives on its own branch; the Android build folder exists only in the main checkout. A local branch `w-test` merges them for the tablet.
- **Reverse:** delete the local branch.

### DEC-006 — Bug report uses the system Share sheet, not a clipboard copy
- **Why:** no clipboard package is installed and new native dependencies need a rebuild and your sign-off.
- **Reverse:** add `expo-clipboard` and call it next to `Share.share`.

### DEC-007 — Free-tier limits are counted per calendar month; a limit blocks new actions only
- **Why:** the brief gives "3 capture notifications" without a period. Per month matches how the app already groups data.
- **Alternatives:** lifetime counts (would lock new users forever).
- **Reverse:** change `LIMITS` and the counting window in one place.

### DEC-008 — iOS model detection is user-stated, not read from the device
- **Why:** reading the iPhone model needs `expo-device` (a new native module). The guide asks "Does your iPhone have an Action Button?" instead.
- **Reverse:** add `expo-device` and derive it.

### DEC-009 — Sentry SDK not wired
- **Why:** needs a Sentry account and DSN (free signup) plus a native rebuild. The vendor-neutral `setErrorSink` hook is ready; the Report a bug flow already works without it.
- **Reverse:** see TODO-003.
### DEC-W2-1 — Debt payments are income-kind personal entries
- **Why:** reuses the append-only entries table, sync path, export and delete; no new ledger. A payment is a NEW entry (category "Debt payment"), never an edit.
- **Alternatives:** a separate settlements table (more migrations, export and delete code).
- **Reverse:** add a table and migrate entries with category "Debt payment".

### DEC-W2-5 — Personal rebuilt from divitap_personal_v2.html; default profile stays the first one
- **Why:** the v2 mockup supersedes the earlier one. Default selection is the first profile (mockup starts on All) so `.maestro` flows that type into `personal-amount-input` keep working; All Profiles is one tap away. Quick capture IDs are `personal-capture-*` to avoid clashing with the older add-entry form.
- **Reverse:** default `selectedSpaceId` to null and update the flows.

### DEC-W2-3 — Settle sheet is inline, category picker stays visible
- **Why:** no Modal dependency in the existing screen and Maestro flows use `personal-category-*` chips, which must stay visible. The auto button sets the category instead of opening a hidden picker.
- **Reverse:** wrap in a Modal / collapse the chips.

### DEC-W2-4 — `suggestCategory` is separate from `detectCategory`
- **Why:** the task asked for a pure core helper returning the Personal screen's category labels; the mobile `detectCategory` uses a different category set (Add Expense).
- **Reverse:** merge both keyword tables later.
### DEC-W2-6 — Hand-captured payments live in `local_pending_payments`; paid-from is a column
- **Why:** these are not notification captures, so they stay out of the capture inbox and Home. Routing appends a personal entry, then marks the pending row routed. `paid_from` on entries records how a debt payment was paid.
- **Reverse:** drop the table and column (draft server migration notes the rollback).
