# DiviTap Development Environment Setup Log

- **Workspace:** `C:\Users\[redacted]\Downloads\Project DiviTap`
- **OS / Architecture:** Windows (`10.0.26300.0`) / `AMD64` (64-bit)
- **Package Manager:** `winget` (`v1.29.380`)
- **iOS / Xcode:** Skipped (Windows machine, not macOS)

## Pre-installed Checks
- **Git:** `2.51.0.windows.1` (already installed; skip reinstall)
- **Node.js / npm:** `v26.14.0` (Active LTS) / `12.2.3` (already installed; skip reinstall)
- **Java:** Temurin `25.0.5.1` currently installed; JDK 17 still needed
- **WSL2:** Enabled (Default Version: 2)
- **Missing:** `gh`, JDK 17, Android Studio / SDK, Docker Desktop, Supabase CLI

## Step Log

### Step 1: Git (Done)
- Verified `git --version` -> `git version 2.51.0.windows.1`
- Confirmed `user.name = darknp611-ctrl`, `user.email = [redacted]`
- Set `init.defaultBranch = main` and `core.longpaths = true`

### Step 2: GitHub CLI (Done)
- Installed `GitHub.cli` (`gh version 2.106.1`) via `winget`.
- Completed browser device login as `darknp611-ctrl` (`https` git protocol).

### Step 3: Node.js & npm (Done - Skipped Install)
- Already installed: Node.js `v26.14.0` (Active LTS) and npm `12.2.3`.

### Step 4: JDK 17 (Done)
- Installed `EclipseAdoptium.Temurin.17.JDK` (`17.0.21.1+2`) via `winget`.
- Updated User `JAVA_HOME` to `C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot` (overriding previous JDK 25 User variable).
- Verified `java -version` -> `openjdk version "17.0.21.1" 2026-11-17`.

### Step 5: Android Studio & SDK (Done)
- Installed Android Studio (`2026.2.3.6`) via official interactive installer (`C:\Users\[redacted]\Downloads\android-studio-rabbit3-windows.exe`) and completed Standard Setup Wizard.
- Set User `ANDROID_HOME` to `C:\Users\[redacted]\AppData\Local\Android\Sdk` and added `platform-tools`, `emulator`, and `cmdline-tools\latest\bin` to User `Path`.
- Installed/verified via `sdkmanager`: `platform-tools` (`37.0.3`), `cmdline-tools;latest` (`24.0.0`), `platforms;android-35` (`2.0.0`), `platforms;android-37.0` (`2.0.0`), `build-tools;36.0.0`, `emulator` (`37.3.10`).
- Verified `adb version` (`1.0.41` / `37.0.3-16887417`) and `sdkmanager --list_installed`.

### Step 6: Docker Desktop (Done)
- Installed Docker Desktop `4.102.0` (`247973`) via official installer (`C:\Users\[redacted]\Downloads\Docker Desktop Installer.exe`) using WSL2 backend.
- User accepted terms and started Docker Desktop.
- Verified `docker version` (Client/Engine `29.10.1`) and `docker run --rm hello-world` ("Hello from Docker!").

### Step 7: Supabase CLI (Done)
- Initialized `package.json` (`divitap`, `private: true`) and installed `supabase` (`--save-dev`) in the workspace.
- Verified `npx supabase --version` -> `3.5.0`.
- Running `npx supabase init` and `npx supabase start` per user request.

### Step 8 & 9 (Previous Plan): Physical Phone Check (Skipped)
- User skipped physical Samsung phone check and moved to Emulator + Maestro E2E setup.

### Step 7b: Local Supabase Stack (Done)
- Ran `npx supabase init` and `npx supabase start` successfully.
- Local API running at `http://127.0.0.1:54321` and Supabase Studio at `http://127.0.0.1:54323` (keys/secrets omitted from logs).

## E2E Setup Step Log

### E2E Steps 1–2: Java, Android SDK & Virtualization (Done)
- Verified `JAVA_HOME` (`17.0.21.1`), `ANDROID_HOME`, `adb` (`37.0.3`), `sdkmanager` (`24.0.0`).
- Verified `HypervisorPresent = True`, `WHPX(10.0.26300) is installed and usable`, `TotalRAM = 7.9 GB`.

### E2E Step 3: Maestro CLI (Done)
- Downloaded `maestro.zip` (`2.13.0`) from official `mobile-dev-inc/Maestro` GitHub releases and extracted to `C:\Users\[redacted]\AppData\Local\Programs\maestro-cli\maestro`.
- Added `C:\Users\[redacted]\AppData\Local\Programs\maestro-cli\maestro\bin` to User `Path`.
- Verified `maestro --version` (`2.13.0`) and `maestro --help` in a new PowerShell process.

### E2E Steps 4–5: Android API 34 System Image & `divitap_test` AVD (Done)
- Per `docs.maestro.dev`, Maestro supports API levels 29, 30, 31, 33, 34; chose **API 34** (`system-images;android-34;google_apis;x86_64`).
- Installed `system-images;android-34;google_apis;x86_64` via `sdkmanager`.
- Created `divitap_test` AVD (`pixel_7`) via `avdmanager`; configured `hw.gpu.enabled=yes`, `hw.gpu.mode=auto`, `hw.keyboard=yes`, and `hw.ramSize=2048` (safe for 7.9 GB total PC RAM with Docker/Supabase running; free RAM before boot was ~1.19 GB).

### E2E Steps 6–8: Emulator Script, Smoke Test & Notification Test (Done)
- Created `scripts/start-emulator.ps1` and `.maestro/smoke_settings.yaml`.
- Booted `divitap_test` -> printed `emulator ready`.
- Ran `maestro test .maestro\smoke_settings.yaml`: `Launch app "com.android.settings"` and `Assert that "Network & internet" is visible` both **COMPLETED**.
- Ran `adb -e shell cmd notification post -t "Test" divitap_test "Hello from adb"`, confirmed `NotificationRecord(... tag=divitap_test ...)` in `dumpsys notification`, and verified the notification visually on the emulator via `screencap`.

### E2E Step 9: Maestro Studio (Done - Skipped Install)
- Already installed at `C:\Users\[redacted]\AppData\Local\Programs\Maestro Studio\Maestro Studio.exe` (`Start Menu\Programs\Maestro Studio.lnk`); skipped reinstall.

### E2E Step 10: E2E Runner & Verification Scripts (Done)
- Created `.gitignore`, `scripts/e2e.ps1`, `scripts/verify-e2e-setup.ps1`, and `scripts/verify-setup.ps1`.
- Pinned `e2e.ps1` and `verify-e2e-setup.ps1` to `emulator-*` (`--device emulator-5554`) so an attached physical phone (`[redacted]`) does not interfere.
- Verified `scripts/e2e.ps1` (1/1 flow passed in 18s), `scripts/verify-e2e-setup.ps1` (8/8 PASS, exit 0), and `scripts/verify-setup.ps1` (11/11 PASS, exit 0).

### Part 1 Step 12: Unified Verification (Done)
- Updated `scripts/verify-setup.ps1` with all 15 required checks and ran it -> **15/15 PASS** (exit code 0).
- Updated `docs/SETUP_REPORT.md`.

### Part 2: Project Rules, Docs & Private GitHub Repo (Done)
- Created `AGENTS.md`, `.agents/workflows/{checkpoint,resume,gate}.md`, `docs/{SPEC,ROADMAP,HANDOFF,PROGRESS_LOG,DECISIONS,TEST_PLAN,MANUAL_TEST_CHECKLIST}.md`.
- Committed `chore: project rules and docs`, created private GitHub repo `divitap`, and pushed `main`.

### Part 3: Project Scaffold - Step 0 (Done)
- Created monorepo (`apps/mobile` Expo SDK 58, `packages/core`, `supabase/migrations`, `supabase/tests`, `tests/fixtures/notifications`, `.github/workflows/ci.yml`, `.env.example`).
- Recorded RN decision in `docs/DECISIONS.md` and test layers in `docs/TEST_PLAN.md`.
- Verified `npm run lint`, `npm run typecheck`, `npm run test`, `npm run test:db`, and `scripts/verify-setup.ps1` (15/15 PASS).
- Added `workflow` scope to `gh` and pushed `main` to `darknp611-ctrl/divitap`.

### Part 4: Phase 0 Capture PoC & Gate (Done)
- Built 24-fixture notification corpus (`tests/fixtures/notifications/corpus.json`) + `@divitap/core` parser/dedup/state machine (`24/24` = 100%, 0 false positives).
- Built `apps/mobile/modules/divitap-capture` Kotlin module (`NotificationListenerService`, SQLite `CaptureStore`, `DiviTapQuickActionReceiver`) + `withDiviTapCapture.js` config plugin + Pending Inbox UI.
- Verified Kotlin unit tests, Android instrumentation tests (`3/3` across module + app), Maestro E2E (`2/2` flows via `scripts/e2e.ps1`), and wrote `docs/IOS_POC_PLAN.md`, `docs/POC_RESULTS.md`, `docs/MANUAL_TEST_CHECKLIST.md`, and `docs/GATE_REPORT.md`.
- Tagged `phase-0-done` and pushed `main` + tag; waiting at Phase 0 gate for user approval.
