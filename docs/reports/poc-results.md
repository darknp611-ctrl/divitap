# Phase 0 PoC Results

## 1. Parser Accuracy (Fixture Corpus)
- **Corpus:** `tests/fixtures/notifications/corpus.json` (**24 synthetic fixtures** across Google Wallet, Samsung Wallet, PayPal, Chase, BNP Paribas, RBC, and `com.android.shell` in English and French, including 9 negative samples: promos, 2FA/OTPs, declined payments, statements, loyalty prompts, and non-allowlisted apps).
- **TypeScript (`@divitap/core`) Result:** **24 / 24 (100%)** accurate; **0 false positives** on negative samples.
- **Kotlin (`com.divitap.capture`) Unit Tests:** `NotificationParserTest` passed (`:divitap-capture:testDebugUnitTest`).
- **State Machine & Dedup Verified:**
  - `PENDING -> POSTED` updates the existing record rather than duplicating.
  - Two identical coffee purchases separated beyond the 15-minute dedup window remain two separate captures.
  - Refunds (`REFUNDED`) automatically link `linkedCaptureId` to the matching original purchase.
  - Raw notification text is discarded in memory after parsing and never serialized or stored in SQLite.

## 2. What the `divitap_test` Emulator Proved
- **Headless Listener Capture:** `NotificationCaptureAppTest` (`:app:connectedDebugAndroidTest`) confirmed `DiviTapNotificationListenerService` binds cleanly, receives `adb`-injected `com.android.shell` payment notifications with no Activity open, parses integer minor units + currency + merchant, and persists to `divitap_captures.db`.
- **Headless Quick Actions:** `CaptureInstrumentationTest` and `NotificationCaptureAppTest` verified `DiviTapQuickActionReceiver` updates `user_decision` (`PERSONAL`, `SHARED`) in SQLite without launching React Native.
- **Notification Shade Limitation & Coverage:** Maestro does not reliably tap Android system notification shade quick-action buttons across OS versions/skins; therefore, shade/receiver quick-action handling is verified by Android instrumentation tests (`UiAutomator` + `BroadcastReceiver`), while Pending Inbox UI flow is verified by `.maestro/capture_smoke.yaml`.
- **Maestro E2E (`scripts/e2e.ps1`):** `2/2` flows passed (`capture_smoke` in 35s, `smoke_settings` in 26s) on `emulator-5554`.
- **iOS PoC Plan:** Documented in `docs/IOS_POC_PLAN.md` (no iOS build on Windows).

## 3. What Could NOT Be Verified Without a Real Samsung Wallet Payment
- **Real production notification payloads:** All 24 corpus fixtures are synthetic; real-world Google Wallet, Samsung Wallet, and regional bank phrasing/formatting variations remain untested until manual phone testing.
- **Samsung One UI Restricted Settings gate:** Sideloaded APKs require manual *Allow restricted settings* in Android App Info before Notification Access can be toggled on a real Samsung phone.
- **Samsung Background / Sleeping Apps killer:** Whether Samsung One UI kills `DiviTapNotificationListenerService` after hours/days with the screen locked and battery optimization active.
- **Real NFC Tap-to-Pay wake & lock-screen notification timing:** Only physical hardware with a live card tap tests real-world timing.
