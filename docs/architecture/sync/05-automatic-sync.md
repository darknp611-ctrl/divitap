# Design 5: automatic sync

> `App.tsx` line numbers below are from when this was designed. That code is now in `apps/mobile/src/app/`: `useAppData.ts` (refresh and sync), `useAppLinks.ts` (links) and `useAppActions.ts`.

Status: reviewed (2 reviewers), findings resolved. Approved by the owner 2026-12-12. Depends on Designs 2 and 3.

## Problem
Sync runs only on "Sync now" (`handleSyncNow`, `App.tsx:595`). FAILED items have no retry action.

## Design
- **One runner** in `App.tsx`: `requestSync(reason)` with a single in-flight promise. Every trigger,
  including the Sync button, goes through it, so two runs never overlap (no double `attempts`).
- **Triggers:** end of `refreshAll` (it already runs after every local write and on every foreground,
  `App.tsx:400-402`), and right after sign-in so pre-sign-in entries upload at once. No connectivity
  trigger: there is no NetInfo, and a later foreground or write covers it.
  `shortcut: no connectivity listener, add NetInfo if users report slow sync after reconnecting.`
- **What counts as a failed run:** at least one push or pull returned a transient error. Items skipped
  on purpose (another account's data, waiting for a parent, signed out) do not count.
  `flushOutboxToSupabase` returns a separate `transient` count for this.
- **Backoff:** after the n-th failed run in a row (n starting at 1), automatic runs wait
  `min(30 s * 2^(n-1), 30 min)` ±20% jitter. While the app stays open, one `setTimeout` fires the
  retry; it is cleared when the app goes to the background and recomputed on foreground. Success
  resets n to 0. "Sync now" ignores the wait but still uses the in-flight guard.
- **FAILED items:** Settings lists them with their reason and "Try again", which sets status back to
  PENDING and keeps `attempts`. The snapshot gets a failed-item count for this list. CONFLICT items
  are handled by Design 2's conflict actions, not here.
- **Foreground only.** No background fetch or WorkManager job.
- Signed out or no backend configured: no automatic runs.

## Tests
- core: `nextSyncDelayMs(n, rand)` grows, caps at 30 min, stays within jitter.
- mobile: two overlapping requests (trigger + button) start one run.
- mobile: a run with only skipped items does not increase n; a transient error does; success resets.
- mobile: "Try again" moves FAILED → PENDING and keeps `attempts`.

## Risks
- Without NetInfo, sync after reconnecting waits for the next foreground or write.

## Implementation notes
- `createSyncRunner` (`apps/mobile/src/data/syncRunner.ts`) and `nextSyncDelayMs` (core). Each run is
  push then pull; it records "Last synced" or the error in `local_app_settings.last_sync`.
- Settings shows the last result and lists failed uploads with "Try again".

