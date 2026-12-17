# DiviTap content review (2026-12-14)

Read-only. Companion to `audit-file-by-file.md`. "Opened" = read in this pass; "grep" = found by search across the tree.

## Findings, worst first

| # | Finding | Where | Evidence | Suggestion |
|---|---|---|---|---|
| 1 | **Demo scaffolding in a shipped screen.** `HomeScreen` builds fake ledger entries and captures (`buildSampleLedgerEntries`, `buildSampleCaptures`) and has `simulateError` / `simulateOffline` toggles | `apps/mobile/src/screens/HomeScreen.tsx:64,101,190-206` | opened | Confirm it is gated off in release. If it is only a design-review aid, move it behind `__DEV__` or into the prototype folder later |
| 2 | **Two licenses on one repo.** `LICENSE` says proprietary and confidential; `LICENSE-MIT` says free to use; `LICENSING.md` says "pick one depending on who you are". No `license` field in any package.json | root | opened | You decide: one license. If the code is meant to be proprietary, drop MIT. If open source is the plan, say so in `LICENSE` |
| 3 | **EAS preview profile points at production.** `preview` has `channel: production` and `environment: production` | `apps/mobile/eas.json` | opened | A preview APK would receive production OTA updates and production env vars. Give it its own channel and environment |
| 4 | **Uncommitted web dependencies.** `react-dom` and `react-native-web` were added, though the product is Android-first and `app.json` still carries a `web` block | `apps/mobile/package.json` (working tree) | git diff | Decide whether a web target is wanted. If not, revert those two lines (your change, so I did not touch it) |
| 5 | **Old project name inside the archive.** `project-prompt.md` (72 KB) is a brief for "Juvaru", not DiviTap | `docs/archive/project-prompt.md` | grep: only 2 files in the tree say "juvaru" | Already archived and labelled. Leave it frozen; the archive README documents the rename |
| 6 | **Untracked 87 MB `_attic/`.** 69 MB of old test output, 4 MB Gradle output, a stale graph, and 20 text files + 34 images of the rejected redesign. Not ignored, so every `git status` shows it | `_attic/` | du/find | Move the 20 text files into `docs/archive/`; keep the rest untracked and ignore the folder (see move-plan.csv) |
| 7 | **Duplicate assets.** `splash-icon.png` = `splash-icon-dark.png`; `android-icon-foreground.png` = `android-icon-monochrome.png` | `apps/mobile/assets/` | identical SHA-256 | Harmless. The monochrome copy is what Android 13 themed icons need. Leave it |
| 8 | **Hex colors outside the token system.** `#40D8EC` appears in `app.json` (adaptive icon and both splash backgrounds) | `apps/mobile/app.json` | opened | JSON cannot import tokens. Acceptable, but add a check in `build-tokens.mjs` that these equal the brand token |
| 9 | **One `any`.** | `packages/ui/src/components/Logo.tsx` | grep | Trivial. Fix when touching the file |
| 10 | **One `console.error`** in the app shell | `apps/mobile/App.tsx:432` | grep | Becomes the crash-reporter hook when observability is added |
| 11 | **Overlapping dated reports.** `setup-log`, `setup-report`, `audit-report`, `e2e-setup-report`, `gate-report`, `poc-results` | `docs/reports/` | opened README | Frozen by rule. Nothing to do; `handoff.md` is the source of truth |
| 12 | **No TODO/FIXME markers** anywhere in apps, packages, scripts or supabase | whole tree | grep | Good sign (or the debt is tracked in docs: `docs/engineering/blockers.md`) |

## Checks that came back clean

- **Secrets:** no JWTs, service-role keys, private keys, keystores or APKs tracked. The three grep hits for "service_role" were a test asserting it is absent, a Supabase config comment, and a progress-log sentence about `SecureRandom`. `.env.example` holds names only. Redacted file:line only, no values printed.
- **React in `packages/core`:** zero imports of react, react-native or expo.
- **Hex colors in app/UI source:** none outside the generated `tokens.ts`.
- **Prototype HTML:** `docs/design/wireframes.html` and the two `_attic` HTML files make no `fetch`, Supabase or external-URL calls. No HTML imports app code. No HTML looks like a web client, so the `apps/web/` fork does not arise from the files; it arises from the `react-native-web` change (finding 4).
- **Java / native in design folders:** none. The only `.java` file is generated `BuildConfig.java` inside `_attic` build output. The capture module is all Kotlin. Nothing to relocate.
- **Misplaced license (`apps/mobile/LICENSE`):** the file does not exist. The brief's example does not apply.
- **Doc links:** `npm run docs:check` passes (61 files, 183 links). Paths that a move would affect: none for the 20 `_attic` files (no tracked file references them).
- **Android hardening:** `allowBackup: false`, SQLCipher enabled, unused permissions blocked in `app.json`.

## What each major content area holds (opened or sampled)

- **`App.tsx`:** one component, `DiviTapAppShell`, around 1,000 lines. 8 `useState`, 6 `useEffect`. It owns auth/session, deep links, sync runner wiring, capture refresh, and imports about 40 functions from `localDb` and 11 from `supabaseClient`. Role: composition root plus all orchestration.
- **`localDb.ts`:** 1,760 lines. Schema creation (15 tables) and in-place migrations, plus CRUD for groups, friends, ledger, budgets, recurring rules, captures, consents, settings, and the outbox (72 mentions). Role: schema + migrations + repositories + some business flows in one file.
- **`GroupsScreen.tsx`, `HomeScreen.tsx`:** about 1,300 lines each with 132 and 99 style references; local helper components (`Pill`, `Tag`, `Initials`) live inside the screen files.
- **`supabase/migrations`:** 11 files named by phase (`phase0`, `phase1`...) rather than by capability. Fine for history, awkward for navigation.
- **Kotlin module:** parsing and signed-config logic sit in `core/` (pure, unit tested); Android service glue sits beside it. This is the cleanest layer in the repo.
