# Progress Log

## 2026-12-08 — Environment Setup & Step 0 Scaffold
- Verified all 15 environment checks via `scripts/verify-setup.ps1` (Windows `AMD64`, Git, `gh`, Node `v26.14.0`, JDK `17.0.21.1`, Android SDK/Studio, Docker `4.102.0`, Supabase CLI `3.5.0`, Maestro `2.13.0`, `divitap_test` API 34 AVD).
- Created project rules, workflows, docs, and private repo `darknp611-ctrl/divitap`.
- Scaffolded monorepo (`apps/mobile`, `packages/core`, `supabase/`, CI workflow, `.env.example`); passed lint, typecheck, unit tests, and DB smoke tests.

## 2026-12-08 — Phase 0 Capture PoC & Gate
- Built `tests/fixtures/notifications/corpus.json` (24 synthetic fixtures: EN/FR wallets, banks, refunds, reversals, promos, OTPs, declined, unallowlisted) and `@divitap/core` parser/dedup/state machine (`24/24` = 100% accuracy, 0 false positives).
- Implemented native Kotlin module `apps/mobile/modules/divitap-capture` (`DiviTapNotificationListenerService`, `CaptureStore` SQLite without raw text, `NotificationParser`, `DiviTapQuickActionReceiver`, debug-only `com.android.shell` allowlist toggle) + Expo config plugin `apps/mobile/plugins/withDiviTapCapture.js` + Pending Inbox UI in `apps/mobile/App.tsx`.
- Built standalone `app-debug.apk` (`debuggableVariants = []`), passed Kotlin unit tests, passed Android instrumentation tests (`2/2` module + `1/1` app headless listener), and passed Maestro E2E (`2/2` flows via `scripts/e2e.ps1`).
- Wrote `docs/IOS_POC_PLAN.md`, `docs/POC_RESULTS.md`, `docs/MANUAL_TEST_CHECKLIST.md`, and `docs/GATE_REPORT.md`; tagged `phase-0-done`.

## 2026-12-08 — Resume Audit, CI Repair, Rule Merge & Editable Design System
- Created safety snapshot `pre-resume-snapshot` (`ee90af3`) and `docs/AUDIT_REPORT.md`.
- Repaired GitHub Actions CI `android-debug-apk` (`5b909e0` — run `48109253600` passed and uploaded `divitap-debug-apk`) and added Samsung Auto Blocker / Play Protect steps to `docs/MANUAL_TEST_CHECKLIST.md`.
- Merged `DESIGN.md` & safety rules into `AGENTS.md`; added `docs/BLOCKERS.md` and `docs/DESIGN.md`.
- Built editable design system: `design/tokens.json`, `scripts/build-tokens.mjs` (`npm run design:build`), `@divitap/ui` (10 components + `ThemeProvider` + dev-only `DesignPlayground`), token ESLint/Vitest checks, migrated `apps/mobile/App.tsx`, and added `.maestro/theme_smoke.yaml`.
- Rebuilt `app-debug.apk` locally with `CMAKE_OBJECT_PATH_MAX=160`; `lint`, `typecheck`, `9/9` Vitest tests, and `test:db` passed. Logged post-migration emulator boot timeout under low free RAM (`0.82 GB`) in `docs/BLOCKERS.md`.

## 2026-12-08 — Phase 1 Task 1: DB Schema, Append-Only Ledger & RLS
- Added `supabase/migrations/20261208000002_phase1_foundation.sql` (`profiles`, `friends`, `groups`, `group_members`, append-only `ledger_entries` & `audit_log`, `personal_spaces`, `personal_entries`, `consent_records`, `delete_and_anonymize_account`, forced RLS + `REVOKE UPDATE/DELETE` + mutation trigger).
- Added `supabase/tests/rls_and_ledger_test.sql` and verified `npm run test:db` passes on local Supabase Postgres 17.

## 2026-12-08 — Phase 1 Task 2: Pure TS Splits, Balances & Sync Outbox
- Implemented `packages/core/src/splits.ts` (all 6 split types: `equal`, `exact`, `percent`, `shares`, `adjustment`, `manual_itemized` with deterministic remainder assignment), `packages/core/src/ledger.ts` (append-only resolution, shared friend/group balances, `simplifyDebts`, `createRefundReversalEntry`), and `packages/core/src/sync.ts` (offline outbox queue, idempotent retries, version conflict detection).
- Added property-based & unit tests (`splits.test.ts`, `sync.test.ts`); `lint`, `typecheck`, and 16/16 Vitest tests pass.

## 2026-12-08 — Post-Migration E2E Verification & Playground Android Fix
- Stopped local Supabase (`npx supabase stop` with Docker Desktop `bin` on `PATH`), unblocking `divitap_test` cold boot (`BLOCKER-1` resolved).
- Fixed two `theme_smoke` failures in `apps/mobile/App.tsx`: gated Design Playground on `__DEV__ || isDebug` (so standalone `app-debug.apk` with `debuggableVariants = []` exposes it while release builds hide it) and added Android `StatusBar.currentHeight` top padding + token bottom padding to `styles.safe` so header/footer controls do not sit under system bars.
- Updated `docs/DESIGN.md`, verified `npm run lint`, `npm run typecheck`, `npm run test` (`9/9`), rebuilt `app-debug.apk`, and passed `scripts/e2e.ps1` (`3/3` Maestro flows: `capture_smoke`, `smoke_settings`, `theme_smoke`).

## 2026-12-08 — Phase 1 Task 3: Keystore-Backed SQLCipher DB, Auth & Outbox Sync + Checkpoint
- Installed `expo-sqlite`, `expo-secure-store`, and `@supabase/supabase-js` in `apps/mobile`; enabled SQLCipher and SecureStore plugins in `apps/mobile/app.json`.
- Added `generateRandomHexKey()` (`java.security.SecureRandom`) in `DiviTapCaptureModule.kt` / `divitapCapture.ts`, `apps/mobile/src/data/keystore.ts`, encrypted SQLCipher `localDb.ts`, `supabaseClient.ts` (auth + outbox RPC/insert client), and `apps/mobile/src/data/__tests__/offlineSync.test.ts`, plus static `service_role` guard in `packages/ui/src/__tests__/tokens.test.ts`.
- Verified `npm run lint`, `npm run typecheck`, `npm run test` (`6 files / 18 tests`), `npm run test:db` (`DB tests PASSED`), `npx expo prebuild --platform android --clean`, and `./gradlew :divitap-capture:testDebugUnitTest :app:assembleDebug --no-daemon` (`BUILD SUCCESSFUL`).

## 2026-12-08 — Phase 1 Tasks 4–5 & Gate (`phase-1-done`)
- Extended `@divitap/ui` `Input` with optional `secureTextEntry`/`autoCapitalize`, added pure integer formatting and monthly shared-expense helpers (`apps/mobile/src/utils/formatting.ts` + `formatting.test.ts`), and expanded `localDb.ts` & `supabaseClient.ts` for groups, group members, friends/placeholders, personal spaces/entries, consent records, allowlist settings, outbox flush, JSON export, and local/remote account anonymization.
- Wired all 10 Phase 1 screens (`HomeScreen`, `GroupsScreen`, `FriendsScreen`, `AddExpenseScreen` with all 6 split modes, `ExpenseDetailScreen` append-only history/comments/disputes, `SettleUpScreen`, `PersonalSpacesScreen`, `SettingsScreen`, `AuthScreen`, `CaptureOnboardingScreen`) in `apps/mobile/App.tsx` using `@divitap/ui` tokens only.
- Added 3 Phase 1 Maestro E2E flows (`.maestro/phase1_navigation_smoke.yaml`, `.maestro/phase1_splits_and_ledger.yaml`, `.maestro/phase1_personal_and_privacy.yaml`).
- Verified `/gate`: `npm run lint`, `npm run typecheck`, `npm run test` (`7 files / 22 tests`), `npm run test:db` (`DB tests PASSED`), `:divitap-capture:testDebugUnitTest :app:assembleDebug`, `:divitap-capture:connectedDebugAndroidTest :app:connectedDebugAndroidTest` (`3/3`), and `scripts/e2e.ps1` (`6/6` Maestro flows in `4m 31s`). Updated `docs/GATE_REPORT.md`, `docs/MANUAL_TEST_CHECKLIST.md`, `docs/ROADMAP.md`, and `docs/HANDOFF.md`; tagged `phase-1-done`.

## 2026-12-08 — Phase 2 Task 1: Pure Core Engine Extensions (`@divitap/core`)
- Added multi-currency `BigInt` exchange conversion (`convertAmountMinor`, `convertMoney`, `parseMajorToMinorStrict`, `computeConvertedNetBalances`), budget & month-end carry-forward engine (`personal.ts`), on-device merchant rules (`merchantRules.ts`), recurring expense scheduler (`recurring.ts`), CSV importer for other expense apps (`csvImport.ts`), and `Ed25519` signed remote parser config verifier (`signedConfig.ts` via `tweetnacl`).
- Added unit/property tests in `packages/core/src/__tests__/phase2.test.ts`; verified `npm run lint`, `npm run typecheck`, and `npm run test` (`8 files / 29 tests`) pass.

## 2026-12-08 — Phase 2 Task 2: DB Schema, RLS & Client Storage Extensions
- Added `supabase/migrations/20261208000003_phase2_launch.sql` (`budgets`, `recurring_expenses`, `merchant_rules`, `balance_share_links`, `get_readonly_balance_link` RPC, multi-currency `base_currency`/`recurring_rule_id` columns, updated `delete_and_anonymize_account` + forced RLS) and extended `supabase/tests/rls_and_ledger_test.sql`.
- Extended `apps/mobile/src/data/localDb.ts` & `supabaseClient.ts` with SQLCipher CRUD/sync for budgets, recurring rules (`runDueRecurringRules`), merchant rules, balance share links, app locale (`en`/`fr`), and expanded export/anonymization.
- Verified `npm run lint`, `npm run typecheck`, `npm run test` (`8 files / 29 tests`), and `npm run test:db` (`DB tests PASSED`) on local Supabase Postgres 17.

## 2026-12-08 — Phase 2 Task 3: Kotlin Ed25519 Signed Config Verifier, EN/FR i18n & Checkpoint
- Implemented pure RFC 8032 `Ed25519Verifier.kt` + `SignedConfigManager.kt` in `apps/mobile/modules/divitap-capture` (exposed via `DiviTapCaptureModule.kt` & `apps/mobile/src/native/divitapCapture.ts`), cross-tested in `NotificationParserTest.kt` against a real `tweetnacl` signature vector plus tamper/rollback rejection.
- Created typed English/French localization dictionary (`apps/mobile/src/i18n/index.ts`) and parity test (`i18n.test.ts`).
- Verified `npm run lint`, `npm run typecheck`, `npm run test` (`9 files / 30 tests`), and `./gradlew.bat :divitap-capture:testDebugUnitTest --no-daemon` (`BUILD SUCCESSFUL`).

## 2026-12-08 — Phase 2 Tasks 4–6 & Gate (`phase-2-done`)
- Wired all Phase 2 features into `apps/mobile` using `@divitap/ui` tokens & `EN`/`FR` `i18n`: `PersonalSpacesScreen` (monthly budgets, over-budget badges, merchant suggestions, carry-forward reimbursable summary & clearing), `AddExpenseScreen` (`BigInt` multi-currency rate input + USD preview, recurring schedule creation, merchant suggestions), `GroupsScreen` (converted USD net balances, read-only balance share links create/revoke, recurring schedule list/toggle/run-due, CSV import from other expense apps), `HomeScreen` & `FriendsScreen` (on-device capture merchant suggestions + converted net balances), and `SettingsScreen` (`EN`/`FR` language switcher + in-app Privacy Policy modal).
- Added `docs/PRIVACY_POLICY.md`, `docs/PLAY_STORE_DECLARATIONS.md`, and 2 Phase 2 Maestro E2E flows (`.maestro/phase2_budgets_recurring.yaml`, `.maestro/phase2_import_i18n.yaml`).
- Verified `/gate`: `npm run lint`, `npm run typecheck`, `npm run test` (`9 files / 30 tests`), `npm run test:db` (`DB tests PASSED`), `:divitap-capture:testDebugUnitTest :app:assembleDebug` (`3024` modules), `:divitap-capture:connectedDebugAndroidTest :app:connectedDebugAndroidTest` (`3/3`), and `scripts/e2e.ps1` (`8/8` Maestro flows in `9m 32s`). Updated `docs/GATE_REPORT.md`, `docs/ROADMAP.md`, and `docs/HANDOFF.md`; tagged `phase-2-done`.

## 2026-12-08 — Phase 3 iPhone / Cross-Platform Capture & Gate (`phase-3-done`)
- Implemented `@divitap/core` `iosCapture.ts` (total-only receipt parser `parseTotalOnlyReceiptText`, structured iOS Shortcut payment ingestion `ingestIosShortcutPayment`, `IOS_SHORTCUT_TEMPLATES`, and honest `evaluateCaptureHealth`) with 4 unit tests in `phase3.test.ts`.
- Implemented iOS Swift native module & extensions under `apps/mobile/modules/divitap-capture/ios/` (`DiviTapCapture.podspec`, `DiviTapCaptureStore.swift`, `DiviTapReceiptParser.swift` with Apple Vision `VNRecognizeTextRequest`, `DiviTapCaptureModule.swift`, `DiviTapPaymentIntents.swift`, `DiviTapLockScreenWidget.swift`, `DiviTapShareReceiptViewController.swift`), updated `expo-module.config.json`, and added iOS Info.plist/entitlements to `apps/mobile/plugins/withDiviTapCapture.js`.
- Added `local_capture_inbox` in `localDb.ts`, `CaptureHealthScreen.tsx` (honest diagnostics, iOS guided setup & Shortcuts templates, total-only receipt/share-sheet parser discarding raw text immediately), `EN`/`FR` `i18n`, `.maestro/phase3_ios_capture_health.yaml`, and `docs/IOS_BUILD_AND_TESTFLIGHT.md`.
- Verified `npm run lint`, `npm run typecheck`, `npm run test` (`10 files / 34 tests`), `npx expo prebuild --platform android`, Kotlin unit tests + `app-debug.apk`, Android instrumentation (`3/3`), and `scripts/e2e.ps1` (`9/9` Maestro flows in `10m 44s`); marked Swift Xcode/iPhone verification honestly as pending macOS build host in `docs/GATE_REPORT.md` and `docs/HANDOFF.md`; tagged `phase-3-done`.

## 2026-12-08 — Phase 4 Task 1: Pure Core Insights, Subscriptions, Digest & CSV/PDF Reports (`@divitap/core`)
- Added `packages/core/src/insights.ts` (`computeCategoryBreakdown`, `computeMonthlySpendSeries`, `detectSubscriptions`, `buildDigestSummary`) and `packages/core/src/reports.ts` (`generateReimbursementCsv` + deterministic `%PDF-1.4` `generateReimbursementPdf`).
- Added unit tests in `packages/core/src/__tests__/phase4.test.ts`; verified `npm run lint`, `npm run typecheck`, and `npm run test` (`11 files / 38 tests`) pass.

## 2026-12-08 — Phase 4 Task 2: Household/Trip Group Modes & Digest Storage
- Added `supabase/migrations/20261208000004_phase4_insights_modes.sql` (`group_mode`, `trip_currency` on `groups`, forced-RLS `user_preferences` for digest settings, updated `delete_and_anonymize_account`) and extended `supabase/tests/rls_and_ledger_test.sql`.
- Updated `apps/mobile/src/data/localDb.ts` with `GroupMode` (`standard` | `household` | `trip`), `updateLocalGroupMode`, `getLocalDigestSettings`, and `setLocalDigestSettings`.
- Verified `npm run lint`, `npm run typecheck`, `npm run test` (`11 files / 38 tests`), and `npm run test:db` (`DB tests PASSED`).

## 2026-12-08 — Phase 4 Task 3: Kotlin Digest Mode, Wear OS Tagging, Android Receipt Scan & Checkpoint
- Extended `CaptureStore.kt`, `DiviTapNotificationListenerService.kt`, `DiviTapQuickActionReceiver.kt`, `NotificationParser.kt`, `DiviTapCaptureModule.kt`, and `apps/mobile/src/native/divitapCapture.ts` with Daily Digest Mode notification batching, `WearableExtender` Wear OS quick actions (`Personal`/`Share`/`Ignore`), and `parseReceiptTotalOnly` Android total-only receipt scan (discarding raw text immediately).
- Added Phase 4 English/French strings to `apps/mobile/src/i18n/index.ts` and Kotlin unit tests (`parsesAndroidTotalOnlyReceiptAndIgnoresSubtotal`) in `NotificationParserTest.kt`.
- Verified `npm run lint`, `npm run typecheck`, `npm run test` (`11 files / 38 tests`), and `./gradlew.bat :divitap-capture:testDebugUnitTest --no-daemon` (`BUILD SUCCESSFUL`).

## 2026-12-08 — Phase 4 Task 4 & Gate (`phase-4-done`)
- Added `apps/mobile/src/screens/InsightsScreen.tsx` (category breakdown bar chart, 4-month spend trend bar chart, `detectSubscriptions` list, RFC-4180 CSV & `%PDF-1.4` employer reimbursement exports) linked from `PersonalSpacesScreen`, Household & Trip mode pickers + `tripCurrency` balances/summaries in `GroupsScreen`, Daily Digest Mode toggle + Wear OS quick-action status in `SettingsScreen` & `HomeScreen` digest summary card, and native Android `scanReceiptTextTotalOnly` integration in `CaptureHealthScreen`.
- Added `.maestro/phase4_insights_modes_digest.yaml` and updated `.maestro/phase1_personal_and_privacy.yaml` scroll-to-preview step.
- Verified `/gate`: `npm run lint`, `npm run typecheck`, `npm run test` (`11 files / 38 tests`), `npm run test:db` (`DB tests PASSED`), `:divitap-capture:testDebugUnitTest :app:assembleDebug` (`3029` modules), `:divitap-capture:connectedDebugAndroidTest :app:connectedDebugAndroidTest` (`3/3`), and `scripts/e2e.ps1` (`10/10` Maestro flows in `11m 22s`). Updated `docs/GATE_REPORT.md`, `docs/ROADMAP.md`, and `docs/HANDOFF.md`; tagged `phase-4-done`.

## 2026-12-08 — Phase 1 Branch (`phase/1-instant-capture-currency`): Instant Capture & Home Currency Setting
- Analyzed real Samsung `SM_S928W` (`[redacted]`) logs: Samsung Wallet (`com.samsung.android.spay`) posts `MERCHANT $XX.XX` without payment cue verbs, `POST_NOTIFICATIONS` was denied (`importance=NONE`), and Settings allowlist did not sync to Kotlin `CaptureStore`.
- Updated `@divitap/core` (`capture.ts`, `money.ts`), Kotlin `divitap-capture` (`CaptureStore`, `NotificationParser`, `DiviTapNotificationListenerService`, `DiviTapBootReceiver`, `DiviTapCaptureModule` with ML Kit receipt photo OCR), and `apps/mobile` UI (`CaptureOnboardingScreen`, `CaptureHealthScreen` debug log + OCR, `HomeScreen` Personal/Person/Group/Ignore + Quick Add + Receipt Photo + auto-refresh/deep-link, `SettingsScreen` Home Currency picker, `EN`/`FR` `i18n`).
- Added direct notification-bar routing (`divitap_captures_instant_v2` high-importance channel with `RemoteInput` Group/Person quick choices, `Personal`, and `Open App`, backed by `CaptureStore` `capture_route_queue` and `DiviTapQuickActionReceiver`), plus an automatic active-screen `BottomSheet` Quick-Route modal (`App.tsx`), optional Android home-screen `CaptureQuickPopupActivity` (`SYSTEM_ALERT_WINDOW`), and Step 4 in `CaptureOnboardingScreen`.
- Tested directly on Samsung `SM_S928W` (`[redacted]`): enabled **Appear on top** (`SYSTEM_ALERT_WINDOW: allow`), verified `CaptureQuickPopupActivity` home-screen dialog (`Personal`, `Group: Homs`, `Open DiviTap App`, `Later`, `Ignore`), and polished `DiviTapNotificationListenerService` (`Split/Group` label, `divitap_instant_*` group isolation, cancelling stale `DIGEST_NOTIF_ID`) and verified Samsung shade quick-choice rendering.
- Upgraded notification & popup routing (`App.tsx`, `CaptureStore.kt`, `DiviTapNotificationListenerService.kt`, `DiviTapQuickActionReceiver.kt`, `CaptureQuickPopupActivity.kt`, `NotificationParserTest.kt`) to pre-select ONLY the top 2 most-used groups (`SNA`, `Homs`), track headless & ledger usage counts, and filter/suggest matching groups & friends when typing a letter like `"M"` in `Split/Group` or the live-searchable quick popup.
- Created interactive Phase 2 preview (`docs/PHASE2_WIREFRAMES.html`) comparing 2 teal-anchored palette options (Light & Dark) across all 9 wireframes (`Home`, `Item box item`, `Add/Split`, `Friends`, `Groups`, `Group detail`, `Personal`, `Settings`, `My ID`) ahead of Phase 2.
- Verified `npm run lint`, `npm run typecheck`, `npm run test` (`11 files / 40 tests`), `:divitap-capture:testDebugUnitTest` (`7/7`), `:app:assembleDebug`, and installed onto `[redacted]` (`Performing Streamed Install` -> `Success`, confirmed `Top groups: SNA, Homs`). Real physical purchase & post-reboot physical Samsung test remain with the user.


## 2026-12-11 - Store readiness, backend sync/deletion fixes, redesign pass
- Release signing via `DIVITAP_UPLOAD_*`, new brand assets (`design/generate-brand-assets.py`, `design/store/`), permission cleanup, `allowBackup=false`, battery settings intent, `release.yml`.
- Migration `20261208000005`: Data API grants, TEXT idempotency keys (capture-route keys were not UUIDs), account deletion also scrubs `auth.users`. DB tests extended.
- Core: `classifySyncError`, `PERMANENT_ERROR` -> `FAILED`. Client: skip upload when signed out or when an entry predates sign-in.
- UI: ink-blue single-brand palette, calmer Home hero, `Logo`, sentence-case statuses. All 45 unit tests pass.

## 2026-12-11 - Phase 3 Step 2: second-user attack test, RLS fix, sync designs
- New `supabase/tests/second_user_attack_test.sql`: user B (authenticated and anon) tries to read and write user A's data. It found B could insert personal entries, budgets, share links, merchant rules and ledger rows pointing at A's parents. Fixed by migration `20261211000006_rls_parent_ownership.sql`; the test fails against the old policies and passes now.
- Share-link tokens now use 128 secure random bits (`secureRandomHex` in `keystore.ts`, 3 new unit tests); they were 16 hex chars from Math.random.
- Five sync/auth designs drafted in `.dev/docs/sync-1..5-*.md` and reviewed by six goldfish reviewers. All findings resolved. Waiting for owner approval; nothing implemented.
- Open issue in the live schema (not yet fixed, needs owner decision D-a in sync-2): a group creator can insert a member row with any user id, and any member can rewrite other members' rows. Harmless while groups never upload; must be fixed before Design 2 ships.
- Checks: lint 0, typecheck 0, unit 13 files / 48 tests, test:db 3 files pass.
- Owner decisions recorded in sync-2: personal data stays on the phone; group joining by invitation (link/code, email, optional verified phone). Invitation design reviewed; 3 blockers fixed in the doc (email confirmation is off locally, accept must not let the caller pick the member row, invites readable only by the inviter). Colour preview page added in `.dev/docs/color-preview.html`.

## 2026-12-12
- Release: fixed unsigned release builds (Groovy precedence in the signingConfig line), release tasks fail without an upload key, R8 keep rules for ML Kit registrars (found on a Samsung release install), duplicate rule removed. Commits a9a7693, 7fbc372.
- Owner approved all five sync designs; copied to `docs/designs/` (09c0d80).
- Design 1 identity alias implemented: core rules + 6 tests, local table, `refreshAll` resolution, uploader resolution, other-account banner (en/fr). Checks: lint 0, typecheck 0, unit 14 files / 54 tests. Maestro `sync1_identity_link` passed on the owner's phone against local Supabase.
- Design 2: server migration and DB tests (4 files pass); core upload order (5 tests); app-side queueing, row mapping (7 tests) and parent-first uploader. Unit 16 files / 66 tests, typecheck and lint clean. Not yet run on a device.
- Design 2 complete: invitations UI, conflicts in Settings, inviter name fix, encrypted-DB transaction fix. Phone: sync2_invitations and sync1_identity_link pass. Unit 66, DB 4 files pass.
- Designs 3 (download), 4 (reset/confirm links), 5 (automatic sync) built. Unit 79, DB 4 files pass. Phone: Designs 1, 2, 4 flows pass; Design 3/5 end of sync2 flow not re-run after a test-only scroll fix.

## 2026-12-12 — Visual redesign to the owner's aqua design (styling only)
- New palette in `design/tokens.json` (aqua #56CFE1 accent, black dark mode, pale-aqua light mode, gradient hero/owed/owe tokens); all text pairs still pass the WCAG test.
- Shared UI restyled: pill buttons, solid-aqua chips, filled inputs, 28px cards, floating pill tab bar, glowing + button, gradient empty-state icon. New `GradientSurface` (react-native-svg, no new native module).
- Home: greeting header, gradient balance card with green/red tiles, dashed Item box, + button opening a sheet with Add Expense and Receipt Photo (same destinations as the old buttons).
- Groups/Friends/Personal: large titles with count/month badges; Personal monthly total is a gradient card. Settings: collapsible sections with icon tiles and Expand All.
- No behaviour changed. Maestro flows updated only to open the + sheet / expand Settings sections first.
- Checked on the emulator (light mode) with `.dev/redesign/design_check.yaml`; dark mode and the full Maestro suite not run yet.

## 2026-12-13: Over-the-air updates
- Expo project `@divitap/divitap`; EAS Update channel `production`, runtime = `expo.version`; EAS keeps the Android signing key. Steps in `docs/RELEASE.md`.

## 2026-12-14: Repo audit and risk fixes
- Audit reports in `docs/reports/` (audit-file-by-file, content-review, maturity-assessment, move-plan). Archived 20 redesign-research text files; `_attic/` now ignored.
- Dual license kept and clarified (`LICENSING.md`, `license` field in package.json files). EAS `preview` now has its own channel/environment (create the `preview` env vars in EAS before the next preview build).
- Added Dependabot, CodeQL and a nightly Maestro smoke workflow (`e2e.yml`, **not yet run on GitHub**).
- Added `apps/mobile/src/observability.ts` (scrubbed, vendor-neutral; no vendor wired yet) and split `localDb.ts` into `src/data/local/*` behind the same import path. Verified: lint, typecheck, 99 tests, Android bundle. Not verified: on-device run, `test:db` (Docker was off).

## 2026-12-14: Pre-redesign steps from the handoff review
- Added `docs/design/handoff.md` and `docs/design/prototypes/redesign-2027/` (README, mock data, contract template). No prototype screens yet.
- Added `apps/mobile/src/data/repository.ts`; `AuthScreen`, `SetPasswordScreen`, `GroupInvites` use it, and ESLint now blocks screens/components from importing `supabaseClient`, `localDb` values or `syncRunner`.
- Added `npm run types:db` (needs Docker + local Supabase; generated file not committed yet).
- App.tsx 1,167 -> 1,081 lines: capture-route logic moved to `src/data/captureRoutes.ts`. Verified: lint, typecheck, 99 tests, Android bundle.

- Generated `apps/mobile/src/data/database.types.ts` from the hosted project (`npm run types:db`, uses the linked project) and typed the Supabase client with it. Two dynamic-table call sites stay untyped on purpose. Types need regenerating after each migration.

- 2026-12-14 per-file pass: read core in full, scanned every tracked file, wrote `docs/reports/file-inventory.md` (332 rows, all KEEP, nothing new to move). Fixed env setup docs (`apps/mobile/.env.local`) and the CHANGELOG language list. Found: currency-exponent bugs in Kotlin formatting, `reports.ts`, `csvImport.ts`; placeholder signing key. Verified: lint, typecheck, 99 tests, docs:check.

- 2026-12-14 money fix: currency decimals in `reports.ts`, `csvImport.ts`, `iosCapture.ts`; new `MinorUnits.kt` replaces six `/100.0` sites and the 2-decimal Android parser (which read `$1,234.56` as 1.23). Tests: 2 new core tests (shown failing before the fix), 2 new Kotlin tests. Verified: lint, typecheck, 101 unit tests, `:divitap-capture:testDebugUnitTest` 9/9. Not run on a device.

- 2026-12-17 database hardening: migration 12 + `hardening_test.sql` (server `received_at`, per-author idempotency keys, no forged friends/counterparties, EDIT and target checks, equal group rights with settle-before-removal and invitation-only rejoin, limits, block list). Client pulls on `received_at`. Competitor name removed from docs. Verified: lint, typecheck, 101 unit tests. DB tests pass locally (`npm run test:db`). Not pushed to hosted Supabase; not tried on a device.
- 2026-12-17 audit pass on PR #1 (ecc database, security and TypeScript reviewers): participants must be active group members, per-group advisory lock, case-insensitive balance check, no-rewrite `received_at`, deleted accounts leave groups, blocked senders' links refused, bidi/domain stripping in invite labels, size caps, stricter tests (`expect_error`, no vacuous passes). Accepted risks are listed in handoff.md. DB tests, lint, typecheck and unit tests re-run.
- 2026-12-17 risk follow-up: migrations 12+13 pushed to the hosted project after read-only data checks; types regenerated; limits validated; race test and anon test added. Still open: settlement confirmation and eviction approval (product decisions), `owner` display-only role.
- 2026-12-17 naming cleanup: removed the competitor name everywhere in the tree. the CSV importer file is now `csvImport.ts` (`parseExpenseCsv`), i18n keys `csv*`, Maestro ids `csv-*`, idempotency prefix `csv-import-` (re-importing a file imported earlier would not dedupe against the old key prefix).
- 2026-12-17 UI redesign, Home (PR #11): rebuilt `HomeScreen` from the mockup (aqua hero, tinted swipe Item box, Trash bin with Restore, currency sheet, Split menu, Quick add, FAB rotation, + Alert simulation, toasts). Shared `data/categories.ts` (keyword detection), `utils/money.ts`, `utils/color.ts`; `BottomSheet` restyled; Restore calls native `applyDecision(id,'UNREVIEWED')`. Verified: lint, typecheck, 107 unit tests. Not verified: on a device, Maestro flows. Skipped: the 900ms flying-icon arc (card fade/shrink only), Trash "Delete"/"Clear all" only hide rows on this device, no real currency conversion, no real blur on the bottom bar.
- 2026-12-17 UI redesign, shared components + list screens (PR #11): Button/Card/Chip/Input/ScreenHeader restyled from tokens; Groups/Friends rows use `LetterAvatar` (stable colour per name) and the aqua balance box; Add Expense recoloured; capture privacy screen has progress bar and numbered steps. Verified: lint, typecheck, 107 unit tests. Not done: Expense detail bottom sheet, category picker sheet, Friend detail Ledger/Profile tabs, Maestro run, device check, APK.
- 2026-12-17 UI redesign, remaining screens (PR #11): Add Expense category picker sheet + keyword auto-pick (stores the sub-category label as before); Expense detail restyled (still a full screen). Friend detail already had Ledger/Profile tabs. Verified: lint, typecheck, unit tests. Not done: device check, Maestro, APK.
- 2026-12-18 UI redesign (PR #13, supersedes #11): Home, shared components, glass bottom bar, live drifting backdrop, luxe cards/buttons/chips/empty states, real light theme (full palette + light category tones; effects are theme-aware), theme toggle fixed. Verified on the owner's Galaxy Tab S10 Lite (debug arm64): Maestro 8 flows passed earlier in the day, light/dark screenshots in `docs/design/redesign-evidence/`. Not re-run after the luxury pass: Maestro.
- 2026-12-18 Personal screen: income entries (`kind`, local column added by safe ALTER; spend maths ignores income everywhere), `computeMonthCashflow` (core, 4 tests), cashflow hero card with 3-month bars, budget progress bars, day-grouped entries with show-all, distinct category colours, thousands separators (`groupThousands`, display only). Fixed: duplicate default "Personal Budget" space (racing refreshes; creation now serialised and existing duplicates merge, 3 tests). Debug-only "Load 3 months of sample data" in Settings (`demoData.ts`, 4 tests). Verified: lint, typecheck, 127+ unit tests; screenshots on the tablet. Not verified: Maestro flows after the Personal rebuild.
- 2026-12-18 Settings: profile hero card, visual theme picker, theme choice now remembered across restarts (`theme_mode` app setting). 
- 2026-12-18 backend audit (local Postgres copy, `divitap` schema): every table has RLS; no SECURITY DEFINER function without `search_path`; no anon table grants; anon can run only pure helpers/trigger functions and the intended read-only share-link RPC. Added `supabase/tests/blocked_inviters_test.sql` (the only table without a test). Nothing applied to the hosted project.
- 2026-12-18 tablet Maestro run (debug arm64, animations off): all 12 flows that need no server or notification access passed (capture_prepare, group1_onboarding_auth, phase2_import_i18n, group2_home_redesign, phase4_insights_modes_digest, friends_remove, auth_link_expired, phase1_personal_and_privacy, theme_smoke, phase1_navigation_smoke, phase1_splits_and_ledger, phase2_budgets_recurring). Not run: sync1/sync2 (need local Supabase), capture_smoke (needs notification access), smoke_settings (opens the Android Settings app; fails on this tablet's Settings wording), phase3_ios_capture_health (iOS). Fixed along the way: closing-record row text restored, reimbursement status shown in words.
- 2026-12-18 late pass (PR #13): Expense detail sheet now sizes to its content with a handle and dimmed backdrop; Home card exit is an arc; Trash Delete / Clear all permanently remove ignored captures on the device (new native `deleteIgnoredCaptures`, only rows marked IGNORED; plus the local inbox table), no Supabase change; Add Expense has a "Get today's rate" button (public rates service, only the two currency codes, only when tapped; `rateToMicros` in core, 3 tests + fetch tests). Phone-size (360x640) pass on the tablet found and fixed: clipped bottom-bar labels, wrapped income figures on Personal, clipped savings chip, clipped Groups title and Home name. Verified: lint, typecheck, 157 unit tests, CI green (one transient plugin download failure re-run). Not re-run after these changes: Maestro flows and a device check of the Trash delete and the rate button (owner paused phone tests). Live rates need network access in release builds; not checked offline behaviour beyond the unit test.

- 2026-12-18 fix: GroupsScreen crashed ("Rendered fewer hooks than expected") when a group was opened, because useWindowDimensions sat after the group-detail early return. Moved to the top of the component. No hooks lint rule exists in this repo; scanned all screens/components for the same pattern, none found.

- 2026-12-19 fix: Home plus button moved down to sit above the bottom bar; Android splash logo shrunk (splash-logo*.png) so it fits the circular mask and is no longer cropped; Welcome, Auth, SetPassword and Onboarding no longer paint a solid root background, which left a mismatched strip above the bottom edge. Checked on the tablet (screenshots in docs/design/redesign-evidence/final). Not checked on a phone-size screen.

- 2026-12-22 full audit and fixes (branch `fix/audit-2026-12-22`): see section 0 of `docs/reports/code-audit-2026-12-22.md`. Migrations 14-17 applied to the hosted project after a backup; all 12 DB tests pass there in rolled-back transactions. 285 unit tests (new: local database on `node:sqlite`), 11 Kotlin tests including the 24 shared samples, lint, types and docs check pass. 14 Maestro flows pass on the owner's phone; `sync1` and `sync2` were not run. Swift was edited but never compiled.

- 2026-12-23 luxe theme, Itemized split and personal earnings (branch `feat/luxe-theme-personal-earnings`, PR #28): see the top of `handoff.md`. Verified: 315 unit tests, 11 Kotlin tests, lint, types, docs check, all DB tests (migration 18 on the hosted project). Phone (Android, animations off): all 15 Maestro flows pass on the final build on a Galaxy S24 Ultra (Android 17). `phase2_import_i18n` and `phase3_ios_capture_health` first failed because the floating bottom bar took their tap; they now swipe first. Idle Home on a debug build: 97% of one core before, 18% after; scrolling 0.5% slow frames. Screenshots: `docs/design/redesign-evidence/luxe/`.

## 2026-12-23: Google sign-in, profile, account and CSV import (PR #29, merged as `454c0ac`)
- Core (test first): balance tone, 24-hour filter, import reader and planner, account rules, email-change links. Phone: one-transaction import with one upload, account and picture storage. Server: migration 19 (private `avatars` bucket, sharing rules, `save_my_profile`, `import_batch`) with access-rule tests, applied to the hosted project.
- Screens: Home, Sign In, Settings, a new Import screen; new texts in 8 languages; privacy policy updated. `demoData.ts` and its button and test removed as requested.
- Checks: 357 unit tests, lint and types pass; SQL tests pass on CI. Phone results below.
- Phone (Galaxy S24 Ultra, Android 17): every DiviTap flow passes, including the new `import_and_help`; three flows needed scroll fixes because the floating bar took the tap or the list was off screen. `smoke_settings` fails: it checks stock Android wording that Samsung does not use. `sync1` and `sync2` were not run.
- Design freeze, `v1.0-baseline` against this branch in both themes: Groups, Friends, Personal, the top of Settings and Add Expense are pixel-identical; Home, Privacy & Data and Sign in differ only where asked. The balance card is about 22% shorter.
- Recorded: Ignore, Personal and saved-split flights. A CSV with a bad date is blocked with its line number; a good one imports with matching totals.
- A real Google sign-in worked on the phone and on the hosted project.
- The owner confirmed on the phone that the gallery photo and Manage Account work. Not separately confirmed: an email or password change completed end to end.

## 2026-12-23: Groups, Friends, Settle Up and Android back (in progress)
- Phase 1: plan written after a read-only review. No app code changed.
- Phases 2-5: currency symbols, group name/icon/photo editing, CSV export, reusable balance link, slide to settle, searchable Settle Up, friend-only Add Expense and Settle Up, one Android back handler. Migration 20 (private group photo storage) is live. No new colour tokens.
- Fixed on the way: Settle Up could swap who paid when a debt was recorded under a member id; the friend Settle Up now starts in the right direction for group debts too; Windows builds failed on native paths over 260 characters.
- Phases 6-7 on a Galaxy S24 Ultra: new screens looked at in both themes. Full group names, a shorter Settle Up, an easier slide (a third of the row), larger group icons. The 18 unchanged-screen screenshots were compared pixel by pixel with the last merged version: 17 identical, the dark Friends one was covered by a phone reminder and has to be retaken.
- Real-data check (2026-12-24, a real three-year expense export kept out of git: 284 rows, seven people): every balance matches the file's own totals to the cent for each person as "me", settling everyone ends at zero, a second import adds nothing, and the exported CSV matches the original. It found one bug, now fixed: "Settle all balances" rows were imported as spending.
- Phone flows: 14 passed. `auth_link_expired` and `phase4_insights_modes_digest` failed once and passed on the re-run; the screens looked as if they had received one extra tap, cause not found.
- Owner's design changes (2026-12-24): currency symbols are the same size as the figure and touch it (`$10.00`), and Personal shows `$` instead of `CAD`; a positive overall balance is mint on a dark panel; Edit group has a sideways colour picker where the logo is. The colour is kept in `groups.logo` (`icon:3:7`, `letter:7`), so no migration. In a group's Expenses, an amount is green when you get money back and red when you borrowed; one you have no part in keeps its colour. 393 unit tests, lint and types pass. Not looked at on a phone yet.
- Owner's next changes (2026-12-24): a member's picture fills its whole circle; a group's Expenses has a filter (year, month, date) and a search (name, category, payer, date, amount) where the count was. The filter uses the date shown in the row, which is UTC. 396 unit tests, lint and types pass. Not looked at on a phone yet.
- Group invitations (2026-12-24): the share window no longer asks who the invitation is for, so everyone who joins becomes a new member instead of taking over a name already in the group. The shared message has a web link (`site/index.html`, which opens the app) because chat apps do not make `divitap://` clickable. The page is not published yet, so the link does not work until it is. 398 unit tests, lint and types pass; `sync2_invitations` was updated and not run.
- Manage Account (2026-12-24): a wrong current password now says so under that field, for both Change password and Change email, instead of "email and password don't match". Not looked at on a phone yet.
- Invite page (2026-12-24): published with the owner's approval; the live page matches `site/index.html`. It has a Copy button and tries to open the app by itself on Android, with a button as fallback. Opening the app from the link is not tried on a phone yet.
