# Plan — this pass

Scope decision: see `docs/archive/autonomous-run-2026-12-20/scope-decision.md` DEC-1. This pass does a real device audit, fixes
the SEV-3 bugs that are safe to fix without touching shared Settings layout risk, and ships a
verified debug APK. It does **not** apply live Supabase migrations, wire a live Sentry DSN, or
merge/build a release APK — those are one-way/user-facing and wait for your go-ahead.

## Fixed this pass
- FIX-001: "1 members" grammar in Groups list and Group detail (`GroupsScreen.tsx`).
- FIX-002: Settings "card soup" — Digest/Appearance/Home Currency/Language now sit in one
  shared `Card` with thin dividers instead of four separate stacked cards. `SettingsSection`
  got an additive `bare` prop so Capture/Account & Sync/Privacy/Premium/Profile are unchanged,
  and no testID or Maestro flow was touched (verified: no Maestro flow asserts on Settings).
  Lint/typecheck/213 tests pass; built and installed on the test device with no crash in
  logcat. **Not yet visually confirmed on-device** — the phone locked with a PIN mid-pass, so
  the grouped layout hasn't actually been looked at on screen yet.

## Fixed this pass (continued)
- FIX-005: Personal subtitle truncated to literal ".." (Android/RN webfont + numberOfLines
  quirk). Fixed by shortening the static copy so it never truncates, instead of patching the
  glyph rendering. No testID/Maestro reference to the old string.

## Fixed this pass (continued)
- FIX-003: Home FAB sat right against the Item-box empty-state text (`bottom: 10`). Asked the
  user how far to move it; raised to `bottom: 26`, same horizontal spot. Not yet confirmed
  on-device (phone locked).

## Deferred (backlog, not done this pass — reason given)
- FIX-004: Add Expense form's 3 stacked cards (card-in-card). Looked at this pass and still
  deferred: unlike Settings' 4 near-identical rows, these 3 cards (Total Amount / Share With /
  Split Mode) are each dense and functionally distinct, span 5 Maestro flows, and the audit's
  "card-in-card" note reads more like a background-framing issue than a "too many cards" one —
  merging them risks making the screen harder to scan without a clearer design direction first.
- Supabase live: reviewed the 3 unapplied draft migrations (14 search_path hardening, 15
  personal_space kind, 16 entitlements table + RLS) — all small, additive, non-destructive,
  already have rollback notes, and are already tracked per-migration in
  `docs/operations/USER-TODO.md` (TODO-W5-1/W2-1/W8-1). No Supabase CLI, access token, or DB
  password exists on this machine, so applying them to the hosted project isn't something I can
  do even if asked — that step is yours (`supabase login` + `supabase db push`).
- Sentry: now wired, not live. Installed `@sentry/react-native` + its Expo config plugin, and
  `apps/mobile/src/sentry.ts` forwards the existing `setErrorSink` hook (observability.ts) to
  `Sentry.captureException` whenever `EXPO_PUBLIC_SENTRY_DSN` is set. With no DSN this is a
  verified no-op (2 new unit tests). `docs/operations/USER-TODO.md` TODO-003 has the steps —
  create a free Sentry project, set the DSN, rebuild (native deps changed).
- Full de-bulk token pass (spacing/type scale) and the 10-point rubric scoring per screen: out
  of scope for this pass given the size of a proper pass; next session if you want it.

## This pass's checklist
- [x] Phase 0 audit screenshots + crash hunt (`docs/audit/UI-AUDIT.md`)
- [x] FIX-001 through FIX-003 and FIX-005 fixed; FIX-004 deferred (reason above)
- [x] lint, typecheck, 215 unit tests, docs:check, CodeQL — all pass on PR #27
- [x] debug APK built locally, installed, launched, no crash in logcat
- [ ] visual on-device confirmation of FIX-002/003/005 — not done. The phone locked with a
  PIN partway through, and the tablet's screen timeout is too short to swipe past its (non-PIN)
  lock screen before it re-sleeps. Every "after" screenshot attempt came back solid black.
- [x] report back with the full list above, ask before Supabase/Sentry go-live and before merge

PR #27 is green (4/4 checks) and `MERGEABLE`/`CLEAN`. Not merged — waiting on your go-ahead.
