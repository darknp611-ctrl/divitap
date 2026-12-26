# Design 3: download other members' entries

Status: reviewed (2 reviewers), findings resolved. Approved by the owner 2026-12-12.
Depends on Design 1 (alias) and Design 2, which adds the server columns this needs: `payers_json`,
`version` and `updated_at` on groups / members / friends, `group_members.display_name`, and
`counterparty_user_id` on friend-link entries.

## Problem
Nothing is downloaded. Another member never sees an expense someone else added.

## Design
- **What is pulled** (RLS decides what is readable): groups, group_members, friends where
  `friend_user_id = uid`, ledger_entries. Personal data is pulled only while personal sync is on (Design 2, D-b, changed 2026-12-22).
- **Cursor:** keyset on `(received_at, id)` for ledger_entries (the server's receive time; `created_at` is the phone's "happened at" time and is not used, because a phone that syncs late uploads old `created_at` values; local cursor key `pull_cursor_ledger_entries_v2`) and `(updated_at, id)` for the mutable
  tables, stored per table in `local_app_settings`. Query rows after the cursor, ordered by both keys,
  page 200. Each page advances the cursor as it is applied. Each run first re-reads a 2-minute overlap
  window before the cursor, which catches rows whose transaction committed after a later timestamp;
  applying them again is a no-op.
- **Apply, ledger:** a new `applyPulledLedgerEntries` writes straight to `local_ledger_entries` with
  `INSERT OR IGNORE` on `idempotency_key`. It does **not** use `appendLocalLedgerEntry`, which would
  queue the row for upload. Existing rows are never changed (append-only). Payers and splits are copied
  as integers; nothing is recomputed.
- **Apply, mutable rows:** higher `version` wins; equal keeps local. A local pending update whose
  base version is now behind is marked CONFLICT (new code path; today only upload results do that).
- **Whose id is whose:** splits name user ids, group-member ids or friend-row ids. Extend the Design 1
  resolver: a pulled friend row with `friend_user_id = me` maps that friend-row id to my uid, so a
  friend's 1:1 entry about me counts toward my balance. Member names come from
  `group_members.display_name` (profiles stay private). An id that still does not resolve shows as
  "Unknown member" and still counts, so totals stay right.
- **Losing access:** after a full pull, a local group the server no longer returns (left or removed)
  is archived locally (`archived_at`) and stops syncing. Its history stays on the device.
- **Settings:** "Last synced <time>" after a run whose push and pull both finished; on failure the
  error text and "Try again". The Sync button runs push then pull.

## Offline and duplicates
Offline: pull is skipped. Retries and overlap re-reads change nothing (keyed inserts, version merge).
Two devices of one user: each pulls the other's rows (`created_by = uid` is readable).

## Tests
- core: applying a page twice equals applying it once; an existing row is never changed.
- core: cursor paging with 250 rows sharing one timestamp terminates and gets all 250.
- core: version merge (higher wins, equal keeps local).
- core: scripted two-user scenario, group and 1:1, balances on B equal balances on A.
- DB: B sees A's group ledger only after B claims membership; B sees A's 1:1 entry only when
  `counterparty_user_id = B`.
- mobile: pulled entries never appear in `sync_outbox`.

## Risks
- First pull of a long history is paged; Settings shows "Syncing" until done.

## Implementation notes
- Built in `packages/core/src/pull.ts` (cursor, overlap, version merge, claimed members),
  `applyPulledRows` / `applyPulledLedgerEntries` / `archiveGroupsMissingFromServer` in `localDb.ts`, and
  `pullFromSupabase` in `supabaseClient.ts`. Push and pull run together through Design 5's runner.
- Splits written for a member count for the account that claimed the member (`resolveClaimedMembers`).
- Your own member row is uploaded under your account name (sign-up name, else the email's first part),
  so other members never see the offline default "You".
- Deviation: friends cannot be linked to an account yet (no claim flow), so rows naming you as the
  friend do not exist; only your own friend rows (other devices) are downloaded. Marked `shortcut:`.
- Rows uploaded before payers were sent download as paid in full by their author.

