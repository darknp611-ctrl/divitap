# Plan — this pass

Scope decision: see `.claude/DECISIONS.md` DEC-1. This pass does a real device audit, fixes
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

## Deferred (backlog, not done this pass — reason given)
- FIX-003: Home FAB sits very close to Item-box content on a short screen. Deferred: same
  reasoning as the earlier session's note — the FAB position was deliberately placed by the
  user; revisiting it needs the user's input on where it should sit.
- FIX-004: Add Expense form's 3 stacked cards (card-in-card). Deferred: cosmetic-only change to
  a screen with 6 split modes and heavy Maestro coverage; same reasoning as FIX-002.
- FIX-005: Personal subtitle ellipsis renders as ".." not "…". Deferred: likely a custom-font
  glyph issue, needs a closer look at the font files before touching it.
- Supabase live: no project ref/token search done yet — needs `.env*`/`eas.json` inspection and,
  before any `db push`, a review of the generated SQL with you.
- Sentry live: not installed. Needs a free Sentry account + DSN, which is yours to create (or
  approve me creating via the Sentry API if you have a personal token already in `.env.local`).
- Full de-bulk token pass (spacing/type scale) and the 10-point rubric scoring per screen: out
  of scope for this pass given the size of a proper pass; next session if you want it.

## This pass's checklist
- [x] Phase 0 audit screenshots + crash hunt (`docs/audit/UI-AUDIT.md`)
- [x] FIX-001 grammar fix
- [ ] lint, typecheck, unit tests
- [ ] debug APK built, installed, launched, verified on this device
- [ ] report back with the full list above, ask before Supabase/Sentry go-live and before merge
