# UI / functional audit — 2026-12-20

Device: Samsung SM-S928W (Galaxy S24 Ultra), Android 17, 1440×3120 @600dpi.
App: `com.divitap.app` versionName 0.1.0, debug build already installed (local data: 1 group, 1 friend, 3 pending outbox items).
Screenshots: removed 2026-12-24 to keep the repository small; still in git history under `docs/audit/screens/before/`.

| # | Screen / state | Screenshot | Visual issues | Functional issues | Severity |
|---|---|---|---|---|---|
| 1 | Home, cold launch | 00-cold-launch.png | Hero card nested inside gradient page background (card-in-card); "Sync changes (3)" pill very large; "off" capture toggle label redundant with icon | — | SEV-3 |
| 2 | Home, scrolled | 01-home-scrolled.png | FAB ("+") and quick-capture orb sit right against the Item-box empty-state text; floating bottom nav covers the last ~120px of content on a short screen | None observed | SEV-3 |
| 3 | Groups list | 02-groups.png | "1 members" (grammar); large dead empty space below the single group row | **Fixed this pass**: pluralization | SEV-3 (fixed) |
| 4 | Group detail (Home group) | 02b-group-detail.png | Same card-in-card pattern as Home; large dead space below the empty Expenses tab | Opens without crash (confirms the hooks-order fix from the previous session holds) | — |
| 5 | Friends list | 03-friends.png | Large dead space below the single friend row | — | SEV-3 |
| 6 | Personal | 04-personal.png | Subtitle "Personal + Group Share Contro.." truncates to two literal dots instead of a proper ellipsis glyph (font/renderer quirk, not a crash) | — | SEV-3 |
| 7 | Settings, top | 05-settings.png, 08-settings-scrolled.png | Every row (Payment Capture, Daily Digest, Appearance, Home Currency, Language, Privacy & Data) is its own full-width rounded card with icon chip + shadow — the clearest "bulky" pattern in the app; de-bulk rubric calls for one grouped list with dividers instead | — | SEV-3 (deferred, see PLAN.md) |
| 8 | Add Expense — chooser | 06-add-expense.png | Clean, no issues found | — | — |
| 9 | Add Expense — full form | 06b-add-expense-form.png | 3 stacked white cards (Total Amount / Share With / Split Mode) nested inside the gradient background — same card-in-card pattern; category chip row is cut off at the right edge with no visible scroll affordance | — | SEV-3 |
| 10 | Friend detail (Sneh) | 07-friend-detail.png | Same hero + tabs pattern as Group detail; large dead space below | Opens without crash | — |
| 11 | Settings → Appearance expanded | 09-appearance-expanded.png | Clean | — | — |
| 12 | Home, Dark theme | 10-home-dark.png | Theme switch works, reads well in dark | — | — |
| 13 | Home, rotation attempt | 11-rotated.png | App appears portrait-locked (no rotation occurred) | Not a crash; not investigated further (likely intentional for a phone-first app) | — |

## Crash hunt
- Cold launch: clean.
- Background 3s → resume: clean, no FATAL in logcat.
- Rotation attempt: no crash (app did not rotate — likely orientation-locked).
- `adb shell monkey -p com.divitap.app --throttle 300 --pct-touch 70 --pct-motion 20 --pct-nav 10 300`: 300 events injected, 0 crashes, app still in foreground afterward.
- No FATAL EXCEPTION / AndroidRuntime crash lines in logcat across the whole session.

**Zero SEV-1 (crash/data loss) and zero SEV-2 (broken core flow) found in this pass.** All issues above are SEV-3 (visual/polish).

## Backend state (Settings → Account & Sync, read directly from the device)
- "Local only", "Capture off", "3 waiting to sync" — confirms the backend is not live-connected from this device yet (local-first by design; no Supabase round-trip has been done). This matches the mission brief's complaint.
- Sentry: not wired into the app at all yet (`npm ls @sentry/react-native` finds nothing) — see PLAN.md.

## Not covered in this pass
- Settle Up sheet, Trash sheet, category picker, capture simulator/notification test, tablet screen size, font-scale accessibility sweep, light-theme screenshots of every screen.
