# Design 1: from `local-me` to the real user id

> `App.tsx` line numbers below are from when this was designed. That code is now in `apps/mobile/src/app/`: `useAppData.ts` (refresh and sync), `useAppLinks.ts` (links) and `useAppActions.ts`.

Status: reviewed (2 reviewers), findings resolved. Approved by the owner 2026-12-12.

## Problem
Before sign-in the app runs as the placeholder user `local-me` (`App.tsx:100`, `App.tsx:157`).
Rows written then carry it in: `local_ledger_entries.created_by` and the `participantId`s in
`payers_json` / `splits_json`, `local_groups.created_by`, `local_group_members.user_id`,
`local_friends.owner_user_id`, `local_personal_spaces.owner_user_id`, `local_consent_records.user_id`,
and `local_recurring_rules` (`created_by`, `payer_id`, `participant_ids_json`). Recurring rules keep
producing `local-me` entries after sign-in (`runDueRecurringRules`, `localDb.ts:1056`).
After sign-in new rows use the uid, so one person has two ids and balances split them into two people.

Today, groups and friends are local-only (nothing but ledger rows is uploaded). So this design fixes
**identity**; it does not by itself make old entries upload. Old group entries upload once Design 2
puts their group on the server.

The ledger is append-only: history rows are never rewritten.

## Options
A. Rewrite `local-me` to the uid in every table at first sign-in. Edits ledger history in place; breaks
   when a second account signs in later. Rejected.
B. Append EDIT rows restating each old entry with the uid. Append-only but doubles the ledger and
   every EDIT uploads as a new row. Rejected.
C. **Chosen: an identity alias.** Keep rows as written; record once which account `local-me` is, and
   resolve ids in one place.

## Design
- Local table `local_identity (local_id TEXT PRIMARY KEY, user_id TEXT NOT NULL)`, at most one row
  (`local_id = 'local-me'`). Added through the existing `safeAlters` / `CREATE TABLE IF NOT EXISTS` path.
- First successful sign-in with no row: `INSERT OR IGNORE ('local-me', uid)`. Idempotent.
- `resolveParticipant(id, alias)` in `packages/core`: returns `alias.userId` only when
  `id === alias.localId`; anything else, including `null`, unchanged.
- **One place to apply it:** `refreshAll` (`App.tsx:225-357`) resolves every id in the snapshot before
  `setData`, and sets `currentUserId` to the resolved id. Screens (AddExpense, ExpenseDetail, Friends,
  Groups, Home, Insights, PersonalSpaces, SettleUp) and `formatting.ts:59` already compare against
  `data.currentUserId`, so they need no change. The routing targets sent to the native popup
  (`App.tsx:291, 297`) and the upload mapper resolve too.
- `currentUserId` when signed out but an alias exists: the alias uid, so writing while signed out
  after linking stays one person.
- New local writes after linking use the uid, including recurring rule instances
  (`runDueRecurringRules` resolves the rule's ids).
- **Second account** (alias says X, session is Y): the alias is not re-pointed; X's local data is not
  shown under Y and not uploaded. Settings shows "Data on this phone belongs to another account" with
  sign out. `getOrCreateDefaultPersonalSpace` must pick a space owned by the resolved current user,
  not the first one (`localDb.ts:662`).
- **Account deletion:** `deleteAndAnonymizeLocalData` also deletes the `local_identity` row.
- Existing outbox items that already FAILED with 22P02 (`local-me` is not a UUID) are moved back to
  PENDING once, at linking time.

## Tests
- core: `resolveParticipant` maps only the exact alias id.
- core: balances over mixed `local-me` / uid entries equal balances over all-uid entries.
- mobile: link twice → one alias row; second account does not overwrite; delete account clears it.
- mobile: signed out after linking, a new entry is attributed to the uid.
- mobile: an old group entry whose group is not on the server stays PENDING (not FAILED).
- mobile: `refreshAll` snapshot never contains `local-me` once an alias exists (one test guards every screen).

## Risks
- A shared phone used by two people keeps old data with the first account.

## Implementation notes (2026-12-12)
- Code: `packages/core/src/identity.ts` (pure rules), `localDb.ts` (`local_identity`, `getLocalIdentity`,
  `linkLocalIdentity`), `refreshAll` in `App.tsx`, `flushOutboxToSupabase` (resolves before upload).
- **Changed from the design, second account:** the phone keeps showing its data as the linked
  account's (not hidden) and uploads none of it under the other session; Settings shows the banner.
  Hiding it would also hide anything the second person adds. Nothing reaches the other account either way.
- Tests: the pure rules in `packages/core/src/__tests__/identity.test.ts`. The SQLite and screen paths
  have no unit harness (expo-sqlite), so they are covered by the Maestro flow
  `.maestro/sync1_identity_link.yaml` against the local Supabase stack.
- The FAILED 22P02 retry matches the server message `"local-me"` in `last_error`.

