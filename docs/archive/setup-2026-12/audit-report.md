# DiviTap Resume Audit Report

## 1. Status Table

| Item | Status | Evidence |
| :--- | :--- | :--- |
| **OS & Toolchain (`scripts/verify-setup.ps1`)** | **OK** | 15/15 PASS (`git`, `gh`, Node `v26.14.0`, JDK `17.0.21.1`, Android SDK, Docker `4.102.0`, Supabase `3.5.0`, Maestro `2.13.0`, `divitap_test` AVD, smoke + notification injection) |
| **Git Repo & Private Remote** | **OK** | Clean repo on `main` (`ee90af3`), tags `phase-0-done` & `pre-resume-snapshot`, remote `darknp611-ctrl/divitap.git` |
| **Core Docs (`AGENTS.md`, `SPEC`, `ROADMAP`, `HANDOFF`, `PROGRESS_LOG`, `SETUP_REPORT`)** | **Partial** | Present and accurate for Phase 0; `AGENTS.md` lacks `docs/DESIGN.md` / design-token / error-budget clauses; `docs/DESIGN.md` & `docs/BLOCKERS.md` missing |
| **Monorepo & Dependencies (`npm run lint`, `typecheck`, `test`)** | **OK** | `lint` exit 0, `typecheck` exit 0, Vitest 7/7 passed (`24/24` corpus fixtures, 0 false positives) |
| **Supabase Migrations & DB Tests (`npm run test:db`)** | **OK** | `supabase/migrations/20261208000001_phase0_health.sql` & `supabase/tests/db_smoke_test.sql` pass on local Postgres 17 |
| **Kotlin Capture Module & Instrumentation** | **OK** | `apps/mobile/modules/divitap-capture` + `withDiviTapCapture.js` built; `app-debug.apk` (144.8 MB) signed with Android Debug cert (`minSdk 24`, `targetSdk 36`, `compileSdk 37`) |
| **Maestro E2E (`.maestro/`)** | **OK** | `.maestro/smoke_settings.yaml` & `.maestro/capture_smoke.yaml` present; `scripts/e2e.ps1` passed 2/2 previously |
| **GitHub Actions CI (`.github/workflows/ci.yml`)** | **Broken** | All 3 CI runs failed in `android-debug-apk`: `android-actions/setup-android@v3` errored with `Warning: Failed to find package 'tools'` (`sdkmanager` exit 1) |
| **Phone Manual Install (`docs/MANUAL_TEST_CHECKLIST.md`)** | **Broken / Unverified** | User reported app could not install on physical Samsung phone; no `divitap-debug-apk` CI artifact exists due to CI failure |
| **Editable Design System (`design/tokens.json`, `packages/ui`, `docs/DESIGN.md`)** | **Missing** | `design/tokens.json`, `packages/ui/src/theme/tokens.ts`, UI kit, theme toggle, Design Playground, and token lint rule do not exist; `apps/mobile/App.tsx` uses hardcoded hex colors & font sizes |

## 2. Root Causes
1. **CI `android-debug-apk` failure (`setup-android@v3` default `tools` package):** `android-actions/setup-android@v3` without explicit `packages:` calls `sdkmanager tools`, which is obsolete/removed on newer SDK mirrors, failing every CI build before `./gradlew assembleDebug` and preventing `divitap-debug-apk` upload.
2. **Phone manual install failure (linked + unconfirmed):** Because CI never uploaded `divitap-debug-apk`, or because Samsung One UI *Auto Blocker* / *Install unknown apps* / ABI or sideload checks blocked the debug APK, the real-phone check could not complete.
3. **Missing Design System & Phase D/E items:** Phase 0 was completed before the Phase D (`DESIGN.md` rule merge) and Phase E (`design/tokens.json`, `packages/ui`, token enforcement, Design Playground) requirements were introduced.

## 3. Ordered Fix Plan
1. **Fix CI `android-debug-apk` build** (**Effort: S**) — Touch `.github/workflows/ci.yml` to use Ubuntu runner's preinstalled Android SDK (or pass valid `sdkmanager` packages without deprecated `tools`) and verify a green GitHub Actions run produces `divitap-debug-apk`.
2. **Diagnose & document/unblock Samsung APK install** (**Effort: S**) — Check exact Samsung install error from user; verify `app-debug.apk` installs cleanly via `adb` on emulator / update `docs/MANUAL_TEST_CHECKLIST.md` with Samsung *Auto Blocker* & *Install unknown apps* guidance if needed.
3. **Merge Phase D persistent rule updates** (**Effort: S**) — Merge missing `docs/DESIGN.md` and safety/token rules into `AGENTS.md` and workflow docs (`.agents/workflows/{checkpoint,resume,gate}.md`) without overwriting existing content; create `docs/BLOCKERS.md` template if needed.
4. **Build Phase E Editable Design System & Migrate `App.tsx`** (**Effort: M**) — Create `design/tokens.json`, `scripts/build-tokens.mjs` (`npm run design:build`), `packages/ui` (`tokens.ts`, `Button`, `Card`, `ListItem`, `Amount`, `Avatar`, `Chip`, `BottomSheet`, `EmptyState`, `Input`, `Toggle`, Lucide icons if compatible), theme switch (light/dark/system), dev-only **Design Playground** screen, token-only ESLint/unit check, `docs/DESIGN.md`, and migrate `apps/mobile/App.tsx` preserving all `testID`s and behavior.
5. **Re-verify & update Phase 0 Gate** (**Effort: S**) — Re-run `lint`, `typecheck`, `test`, `test:db`, `scripts/e2e.ps1`, and Android instrumentation tests; update `docs/GATE_REPORT.md` & `docs/HANDOFF.md`, commit, and wait for `"Approved Phase 0, start Phase 1"`.

## 4. What Will NOT Be Touched
- Existing git history, `supabase/migrations/20261208000001_phase0_health.sql`, `tests/fixtures/notifications/corpus.json`, `packages/core/src/capture.ts`, `packages/core/src/money.ts`, and `apps/mobile/modules/divitap-capture/` Kotlin logic (already passing).
- `docs/SPEC.md`, `docs/ROADMAP.md`, `docs/IOS_POC_PLAN.md`, `docs/POC_RESULTS.md`, and `scripts/verify-setup.ps1`.

## 5. Detected Phase & Next Roadmap Item
- **Detected Phase:** **End of Phase 0** (`phase-0-done` tagged locally, but blocked from clean sign-off by broken CI APK upload, unverified phone install, and newly requested Phase E Design System).
- **Next Roadmap Item:** Repair CI APK build + unblock phone APK install + implement Phase E Design System, then complete Phase 0 gate approval before starting **Phase 1** (Foundation: Auth, encrypted SQLite, outbox sync, append-only ledger, RLS).

## 6. Questions for You (Max 3)
1. When your Samsung phone failed to install the app, **which file did you try to install** (did you try downloading from GitHub Actions, or copy `app-debug.apk` from your PC), and **what exact message** appeared on screen?
2. Is **Auto Blocker** turned on in your Samsung phone under *Settings → Security and privacy → Auto Blocker* (which blocks sideloaded APKs even if *Install unknown apps* is allowed)?
