# Google Play Console Declarations — DiviTap (Phase 2 Public Launch)

This document records the exact declarations required for Google Play Console submission of DiviTap (`com.divitap.app`).

## 1. App Access & Core Purpose
- **Category:** Finance (Personal & Shared Expense Tracking)
- **Real-Money Movement:** **None.** DiviTap records expenses and settlements for informational tracking only; it does not initiate bank transfers, card charges, or peer-to-peer payments.
- **Pricing:** Free, no ads, with an optional subscription (DiviTap Premium, monthly or yearly) sold through Google Play Billing. In Data safety, declare **Purchase history**: collected, not shared, for app functionality.

## 2. Notification access (no Play form; prominent disclosure)
Play has no declaration form for `BIND_NOTIFICATION_LISTENER_SERVICE`. It falls under the
"Permissions and APIs that access sensitive information" policy, which requires a **prominent
in-app disclosure** before the system setting opens, and the use must match the store listing.
- **Service:** `DiviTapNotificationListenerService` (bound by the system with `BIND_NOTIFICATION_LISTENER_SERVICE`).
- **Purpose:** opt-in expense detection from the wallet and banking apps the person picks.
- **Disclosure:** `CaptureOnboardingScreen` explains what is read and discarded *before* launching
  `ACTION_NOTIFICATION_LISTENER_SETTINGS`. Record a short screen video of this for review questions.
- **Data minimization:**
  1. Drops any notification whose package is not in the user's allowlist.
  2. Ignores promotions, OTPs and declined payments.
  3. Discards raw notification text in memory after extraction (never written to SQLite, logs or network).
  4. Unconfirmed captures stay on the device; a shared expense needs the person's confirmation.
  5. Release builds strip the shell test package (`BuildConfig.DEBUG` guard).

## 2b. Permissions in the release build
Checked with `aapt2 dump permissions` on the release APK (2026-12-12); the app lock row was added on 2026-12-24 and needs a new check on the next release build:
| Permission | Why | Notes |
| :--- | :--- | :--- |
| `INTERNET`, `ACCESS_NETWORK_STATE` | Sync with the server when signed in | No ads or analytics |
| `POST_NOTIFICATIONS` | Capture prompt and daily digest | Runtime prompt on Android 13+ |
| `RECEIVE_BOOT_COMPLETED` | Re-bind the capture listener after a restart or update | No data read |
| `SYSTEM_ALERT_WINDOW` | Optional quick-split popup over other apps right after a payment | Off by default; special app access the person grants in system settings, explained first |
| `CAMERA` | Receipt total scan on request | Processed on the device |
| `READ_EXTERNAL_STORAGE` (Android 12 and older) | Pick a receipt photo on older Android | Added by the image picker; newer Android uses the photo picker |
| `VIBRATE` | Haptic feedback | |
| `USE_BIOMETRIC`, `USE_FINGERPRINT` | Optional app lock | Off by default; Android checks the fingerprint, face or phone PIN and only answers yes or no |
| Blocked | `RECORD_AUDIO`, `WRITE_EXTERNAL_STORAGE` | Blocked in `app.json` |
| Not requested | `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | The app opens the battery settings list instead, because Play restricts this permission |

## 3. Data Safety form
Personal spending stays on the device unless the person turns on personal sync (optional, off by default). Data below is collected only when the
person signs in, except ML Kit diagnostics.
| Data type | Collected | Shared | Purpose | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Email address | Yes | No | Account management, app functionality | Sign-in; also addresses a person enters to invite someone (deleted on answer or within a day of expiry) |
| Name | Yes | With members of the person's groups | App functionality | The name entered at sign-up, shown to group members |
| User IDs | Yes | With group members | App functionality | Anonymized to "Deleted user" on deletion |
| Financial info: other | Yes | With the group or friend the expense is shared with | App functionality | Expenses the person confirms and shares. Personal expenses and earnings only while personal sync is on (declare as optional; never shared). Not unconfirmed captures, never raw notification text |
| Phone number | Not yet | | | Add when phone invitations ship (needs an SMS provider) |
| App info and performance: diagnostics | Yes | No | Analytics (by Google ML Kit) | Per Google's ML Kit data disclosure; **check Google's current ML Kit page before submitting** |
| Crash logs | No | | | Sentry library present but off without a DSN. Declare crash logs before setting one |
| Ads, location, contacts, messages | No | | | |

### Security practices
- **Encrypted in transit:** Yes (TLS to Supabase Auth and REST).
- **Deletion request:** Yes. In-app **Settings > Privacy & Data > Delete & Anonymize Account**, and the
  hosted `DELETE_ACCOUNT.md` page for requests without the app (its URL goes in Play Console).
- **Independent security review:** No.

## 3b. Financial features declaration
Answer that the app offers **none** of: banking, loans, payments or money transfer, stored value,
crypto, insurance, trading. DiviTap records shared expenses and settlements; it never moves money.

## 3c. Content rating
Questionnaire: utility/finance app; no violence, sexual content, gambling, controlled substances or
user-generated public content; users communicate only by invitation inside private groups. Expected
rating: Everyone.

## 4. Build & Release Integrity Checklist
- Target SDK: API 36 (checked in the release APK manifest).
- `debuggableVariants = []` in release configuration.
- `com.android.shell` capture test allowlist blocked in release builds (`!BuildConfig.DEBUG` guard in `CaptureStore` / `DiviTapCaptureModule`).
- Remote parser config updates verified with RFC 8032 `Ed25519Verifier.kt` + version rollback protection.
- Service-role keys excluded from mobile app bundle (enforced by automated Vitest check).
- A release build without the upload key stops with an error (`allowDebugSignedRelease` guard).
