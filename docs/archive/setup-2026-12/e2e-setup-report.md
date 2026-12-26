# DiviTap E2E Test Environment Setup Report

- **Machine:** Windows (`10.0.26300.0`), `AMD64` (64-bit), 7.9 GB RAM
- **Hardware Acceleration:** `HypervisorPresent = True`; `WHPX(10.0.26300) is installed and usable` (`emulator -accel-check` exited `0`)

## Installed / Verified Versions
- **Java (`JAVA_HOME`):** Eclipse Temurin JDK `17.0.21.1+2` (`C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot`)
- **Android SDK (`ANDROID_HOME`):** `C:\Users\[redacted]\AppData\Local\Android\Sdk`
  - `adb`: `1.0.41` (`37.0.3-16887417`)
  - `emulator`: `37.3.10.0` (`build_id 16970787`)
  - `cmdline-tools;latest`: `24.0.0`
- **Maestro CLI:** `2.13.0` (`C:\Users\[redacted]\AppData\Local\Programs\maestro-cli\maestro\bin\maestro.bat`, native Windows — no WSL)
- **Maestro Studio:** Already installed at `C:\Users\[redacted]\AppData\Local\Programs\Maestro Studio\Maestro Studio.exe`

## Android API Level & AVD Configuration
- **Chosen API Level:** **Android 14 (API 34)** — `system-images;android-34;google_apis;x86_64`
- **Why API 34:** Current Maestro documentation (`docs.maestro.dev`) explicitly lists API levels `29, 30, 31, 33, and 34` as supported and recommends **API 31+** with the **Google APIs** system image variant; API 34 is the newest explicitly supported version.
- **AVD Name:** `divitap_test` (`pixel_7` profile)
- **RAM & Acceleration:** `hw.gpu.enabled=yes`, `hw.gpu.mode=auto`, `hw.keyboard=yes`, `hw.ramSize=2048` (2048 MB chosen instead of 4096 MB because the PC has 7.9 GB total RAM and runs Docker Desktop / local Supabase concurrently, leaving ~1.19 GB free physical RAM before boot).

## Created Files & Scripts
- `scripts/start-emulator.ps1` — boots `divitap_test` if needed, waits until `adb shell getprop sys.boot_completed` returns `1` and package manager is ready, dismisses keyguard/notification shade, and prints `emulator ready`.
- `.maestro/smoke_settings.yaml` — launches `com.android.settings` and asserts `"Network & internet"` is visible.
- `scripts/e2e.ps1` — ensures `divitap_test` is running, installs the latest debug APK if present, runs `maestro --device <emulator> test .maestro`, and saves JUnit/artifact results to `test-results/`.
- `scripts/verify-e2e-setup.ps1` — runs all 8 E2E health checks and prints a `PASS/FAIL` summary.

## Verification Results
- `scripts/e2e.ps1`: **PASS** (`1/1 Flow Passed in 18s`, JUnit + artifacts saved in `test-results/`).
- `scripts/verify-e2e-setup.ps1`: **8/8 PASS** (`java`, `adb`, `emulator binary`, `maestro`, `AVD exists`, `emulator boots`, `smoke flow passes`, `notification injection works`).
- **Notification Injection (`adb -e shell "cmd notification post -t 'Test' divitap_test 'Hello from adb'"`):** **Works** — verified active in `adb -e shell cmd notification list` (`0|com.android.shell|2020|divitap_test|2000`), `dumpsys notification --noredact`, and visually via `screencap`.

## What You Still Need to Do
- Nothing required for E2E setup. To open the emulator window visibly on your desktop whenever you want to watch tests run or use **Maestro Studio**, run `.\scripts\start-emulator.ps1` from a normal PowerShell terminal in `C:\Users\[redacted]\Downloads\Project DiviTap`.
- When you are ready to save RAM between test runs, close the emulator window or run `adb -e emu kill`, and run `npx supabase stop` if local Supabase is not needed.
