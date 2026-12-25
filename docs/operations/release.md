# Releasing DiviTap to Google Play

## How builds and updates work
- Builds run on Expo (EAS Build), project `@divitap/divitap`. Expo keeps the Android signing key; it is the
  upload key for Play too, so there is no keystore file or password to look after.
  The manual GitHub workflow `release.yml` signs with a keystore from GitHub secrets instead. Play rejects a bundle signed
  with a different upload key, so use that workflow only after exporting this same key from Expo (`eas credentials`). Commands run from `apps/mobile`.
- Over-the-air updates come from EAS Update, channel `production`. A phone downloads a new update when the app
  opens and uses it from the next launch.
- An update only reaches builds with the same `expo.version` in `app.json` (runtime policy `appVersion`).

## Ship a fix to everyone (JavaScript only: screens, text, logic)
`npx eas-cli update --channel production --environment production --message "what changed"`

## Ship a native change (Kotlin, notification layout, new native library, app.json plugins)
1. Raise `expo.version` in `app.json` (for example 0.1.0 to 0.2.0) and `android.versionCode` by one.
2. Friends' APK: `npx eas-cli build -p android --profile preview` and share the download link.
3. Play Store bundle: `npx eas-cli build -p android --profile production`.
Phones still on the old version keep running it until they install the new build.

## Play Store, first time
1. In Play Console create the app, choose **Play App Signing**, and upload the first bundle from the
   `production` profile (`npx eas-cli submit -p android` can upload it once a Play service account is set up).
2. Publish **only** `docs/legal/privacy-policy.md` and `docs/legal/delete-account.md` as public web pages, and use those
   two URLs in Play Console. Do not turn on GitHub Pages for the whole `/docs` folder: it would publish internal reports.
3. Replace every `[SUPPORT EMAIL: fill in before publishing]` in `docs/` with a real address.
4. Phones that installed the APK must uninstall it once before installing from Play (Play re-signs the app).

## Supabase before going live
- Apply all migrations including `20261208000005_api_grants_and_account_deletion.sql`.
- Dashboard: **Settings > API > Exposed schemas** must include `divitap`. Add `divitap://reset-password` and `divitap://auth-callback` to **Auth > URL Configuration > Redirect URLs**, set the real Site URL, and turn on **Confirm email** (Design 4 handles the check-email step).
- Hosted projects require email confirmation by default; the sign-up screen must tell people to check their inbox.
- Database > Extensions: enable `pg_cron` before applying migration 008 (it schedules the daily cleanup of expired invitations). Check `select * from cron.job` afterwards.

## Play Console checklist
- Store listing: icon 512x512 and feature graphic 1024x500 are in `design/store/`, built from the app icon by `design/generate-brand-assets.py` (review them). Add at least 2 phone screenshots.
- Short description (80 chars max), draft: `Split bills and track spending. Payments are captured as you pay.`
- App content: Data safety (use [`play-store-declarations.md`](play-store-declarations.md)), Financial features declaration (Finance category), content rating, target audience, privacy policy URL, account deletion URL.
- Testing: new personal developer accounts must run a closed test with enough opted-in testers for the required period before they can apply for production. Check the current numbers in Play Console, recruit testers early, and upload the first `bundleRelease` to the closed track, not production.
- Before submitting: host the two pages from step 2 and fill in the support email in both.
- Target API: React Native 0.88 targets API 36.

## Readable crash reports (optional)
The app sends crash reports only if a build has `EXPO_PUBLIC_SENTRY_DSN`. To make their code positions readable, also add the repository
secrets `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT`; without the token the upload step is skipped.
