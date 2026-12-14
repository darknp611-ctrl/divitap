# Release plan: Google Play launch and languages

Status: draft for review. Needs owner decisions (marked **Owner**) and approval.

## Where it stands (2026-12-11)
- Release build: R8 minify on (Expo default), resource shrinking now on through the config plugin.
  The capture module ships its own keep rules (`consumer-rules.pro`), so they survive `expo prebuild`.
  `apps/mobile/android/` is generated and gitignored: native settings go in `app.json`,
  `plugins/withJuvaruCapture.js` or the module, never in `android/`.
- CI no longer publishes a debug-signed APK to the public `latest-apk` GitHub release (debug builds
  accept fake test notifications). The release created before this change is still public.
- Signing: `release.yml` signs with the upload key from GitHub secrets. Without the key a local
  `bundleRelease` silently signs with the debug key; Play rejects that bundle. Never upload it.
- Policy pages exist (`PRIVACY_POLICY.md`, `TERMS.md`, `DELETE_ACCOUNT.md`) with
  `[SUPPORT EMAIL]` placeholders, and are not hosted yet.
- `app.json` asks for `userInterfaceStyle: automatic`, but `expo-system-ui` is not installed, so on
  Android the system light/dark setting is not applied (prebuild warns). Fix before screenshots.

## Owner decisions
1. **Support email** for the privacy policy, terms, deletion page and store listing. **Owner**
2. **Crash reporting.** Recommended: **Play Console vitals only** (Android vitals and pre-launch
   reports, no SDK). Keeps "no analytics SDKs" true and the Data safety form at "Diagnostics: No".
   Alternative: opt-in Sentry, which adds an SDK, a privacy-policy section, a Data safety entry
   (crash logs, diagnostics) and a consent toggle. **Owner**
3. **Host the policy pages** by turning on GitHub Pages for `/docs` on `main` (the repo is already
   public). URLs then go into Play Console. **Owner** (repository setting)
4. **Old public `latest-apk` release** on GitHub: the owner keeps it until the app is ready (decision 2026-12-12); delete it then. It cannot be undone. **Owner**
5. **Languages** (see below): confirm the list. Machine-quality translations need a native speaker's
   review before the store listing goes live in that language. **Owner**

## Play Console forms (filled from the repo, owner submits)
- **Data safety:** update `PLAY_STORE_DECLARATIONS.md` for the decided design:
  personal spending stays on the device (decision D-b, 2026-12-11), so "Financial info" covers only
  confirmed shared expenses. Email and optional phone number for invitations are added when
  sync Design 2 ships, not before. Diagnostics: "No" if decision 2 is vitals only.
- **Financial features declaration:** the app does not move money, lend, or hold funds; it records
  shared expenses. Answer "none of these" for banking, loans, payments, crypto.
- **Notification listener:** the permission declaration in `PLAY_STORE_DECLARATIONS.md` section 2,
  plus a short video of the in-app explanation before the system setting opens (Play asks for one
  for sensitive permissions). Owner records it on the phone.
- **Content rating:** questionnaire; no user-generated public content, no violence, no gambling.
- **Account deletion URL:** the hosted `DELETE_ACCOUNT.md`.
- **Target API 36:** confirm in the merged release manifest of the built bundle.

## Release build checks
- `bundleRelease` and `assembleRelease` build with minify and shrink on.
- Install the release APK on the emulator: launch, add an expense, settle, restart. Real capture,
  boot rebind and offline behaviour on the owner's Samsung, recorded in
  `docs/MANUAL_TEST_CHECKLIST.md` (only the owner can confirm real wallet capture).
- Confirm the release build has no `com.android.shell` test allowlist (`BuildConfig.DEBUG` guard).

## Languages
Today: English and French, `t(locale, key)` with ~170 keys and a test that the key sets match.
- Add `es`, `pt-BR`, `de`, `id`, `hi`, `ar`. Each locale file is a full key set; the existing
  parity test is extended to every locale, so a missing key fails CI.
- **Arabic (RTL):** `I18nManager.allowRTL(true)`; when the locale is `ar`, force RTL (needs an app
  restart, which the language picker says). Layouts use `start`/`end`, not `left`/`right`; directional
  icons (chevrons, back) flip.
- **Money and dates:** amounts stay integer minor units; only display changes. Format with
  `Intl.NumberFormat(locale, { style: 'currency', currency })` from minor units divided by the
  currency's own exponent (JPY 0, KWD 3, most 2), not a fixed 100. Dates with
  `Intl.DateTimeFormat(locale)`.
- **Typing amounts:** `parseMajorToMinor` accepts the locale's decimal separator (`12,50` in `de`,
  `fr`, `es`, `pt-BR`, `id`), ignores grouping separators, and rejects ambiguous input instead of
  guessing. Pure function in `packages/core` with tests per locale.
- Store listing per language: short and full description, translated with the app.

## Store listing
- Short description (80 characters) and full description in English first, then each language.
- 8 phone screenshots, light and dark, taken from the release build on the emulator after the
  colour and Home redesign decisions are final (both paused now).
- 512 icon and 1024x500 feature graphic already in `design/store/`; regenerate only if the brand
  colour changes.

## iOS
Swift sources have never been compiled. `docs/IOS_BUILD_AND_TESTFLIGHT.md` gets a "needs a Mac"
list: Xcode build, App Group and extension targets, signing, TestFlight, and a statement that nothing
iOS has been verified.

## Tests
- Locale parity test for every language.
- `parseMajorToMinor`: `12,50` (de) → 1250; `1.234,56` (de) → 123456; `1,234.56` (en) → 123456;
  `12.5.0` rejected; JPY `1,200` → 1200 with exponent 0.
- Currency formatting: exponent per currency, negative amounts, RTL output contains the right digits.
- Release build smoke test on the emulator; real-device checks recorded by the owner.

## Out of scope now
Paid features, in-app review prompts, App Store listing.
