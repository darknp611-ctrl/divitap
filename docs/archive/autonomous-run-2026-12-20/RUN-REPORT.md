# Run report: autonomous completion run (2026-12-20)

Status at 08:00 UTC. Nothing here is merged. Every workstream is an open PR into `feat/autonomous-run`.

## Pull requests
| PR | Workstream | State |
|---|---|---|
| #16 | Plus button, splash crop, first-run bottom band (into main) | CI green after the lint fix (CodeQL, analyze, checks, debug APK) |
| #17 | W7 draft legal documents | docs only, all marked DRAFT |
| #18 | W6 bug-fix service (runbook, Report a bug sheet, error ids) | tests pass; Sentry not wired |
| #19 | W4 iOS Shortcuts guide logic, simulator profile, Apple checklist | logic and tests only |
| #20 | W5 database and OTA hardening (audit SQL, draft migration, backup script, health function) | SQL tests ran on a scratch database |
| #21 | W2 Personal rebuilt from the new mockup, debt account, routing | checked on tablet |
| #22 | W8 premium tiers, paywall, free-tier limits (mock billing) | unit tests; no device check |
| #23 | W3 Settings from the new mockup | checked on tablet |
| #24 | W1 evidence, Maestro updates | evidence only plus two flow edits |

## What was run and what happened
- Combined local branch `w-test` (never pushed): typecheck and lint clean, 212 unit tests pass.
- Tablet (Galaxy Tab S10 Lite): Home, Groups, Personal, Settings, Paywall entry, trash permanent delete, live rate button all checked with screenshots in `docs/design/redesign-evidence/`.
- Maestro, 11 flows pass on the final combined build (rerun 09:22 UTC after the small-screen fixes). Not run: `sync1`, `sync2` (need local Supabase), `smoke_settings`, `phase3_ios`. `capture_smoke` passed on the previous build.
- Phone-size check at 360x640 dp on the tablet display: no crash on any tab, group detail opens and closes twice without a crash. Layout fixes for the Personal month selector and a wider bottom bar are on #21; the Personal label is snug in its pill but nothing is cut. The plus button covers the trash counter on a short Home screen at the top of the page; left as placed by the owner. Screenshots: `docs/design/redesign-evidence/sizes/` (PR #24).

Note: GitHub CI does not run on PRs #17 to #24 because their base is `feat/autonomous-run`, not `main`. Their checks are the local runs described above.

## Not done
- No pixel comparison against the HTML mockups.
- Nothing applied to hosted Supabase. All migrations are drafts (14, 15, 16).
- W4: in-app Shortcuts guide screen, EAS simulator build, Swift compile check.
- W6: Sentry; a global "error id" screen for unhandled errors.
- W8: receipt scan and advanced report have no entry point; native capture is not limited by the free tier, only the Home banner is.
- Release APK: not built (needs your signing decision).
- Sizes other than 360x640 and the tablet; light theme not rechecked on the new Personal and Settings screens.

## Decisions and queue
See `DECISIONS.md`, `USER-TODO.md` and `FOUND-BUGS.md` in this folder.
