# Releasing DiviTap to Google Play

## One-time setup
1. **Create the upload key** (keep the file and passwords out of git; `*.keystore` and `*.jks` are already ignored):
   `keytool -genkeypair -v -storetype PKCS12 -keystore divitap-upload.keystore -alias divitap -keyalg RSA -keysize 2048 -validity 10000`
2. In Play Console create the app, then under **Setup > App signing** use **Play App Signing** and upload the first bundle signed with this key. Back the keystore up somewhere safe: losing it means a support request to reset the upload key.
3. Add these GitHub repository secrets for `.github/workflows/release.yml`:
   `DIVITAP_UPLOAD_KEYSTORE_B64` (output of `base64 -w0 divitap-upload.keystore`), `DIVITAP_UPLOAD_STORE_PASSWORD`, `DIVITAP_UPLOAD_KEY_ALIAS`, `DIVITAP_UPLOAD_KEY_PASSWORD`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
4. Turn on GitHub Pages for the `/docs` folder of `main`. Your policy URLs become `.../PRIVACY_POLICY` and `.../DELETE_ACCOUNT`; use them in Play Console.
5. Replace every `[SUPPORT EMAIL: fill in before publishing]` in `docs/` with a real address.

## Every release
1. Regenerate native files so config changes apply: `cd apps/mobile && npx expo prebuild --platform android --clean`
2. Raise `versionCode` (the workflow input does this) and, for a user-visible change, `version` in `app.json`.
3. Run the workflow **Release bundle** (Actions tab) and download `divitap-release-aab`.
4. Local alternative (Windows PowerShell):
   `$env:DIVITAP_UPLOAD_STORE_FILE="C:\path\divitap-upload.keystore"; $env:DIVITAP_UPLOAD_STORE_PASSWORD="..."; $env:DIVITAP_UPLOAD_KEY_ALIAS="divitap"; $env:DIVITAP_UPLOAD_KEY_PASSWORD="..."; cd apps\mobile\android; .\gradlew.bat bundleRelease`
   Without those variables `bundleRelease` and `assembleRelease` stop with an error. For a local test build only, add `-PallowDebugSignedRelease=true`: it signs with the debug key, and Play rejects it. Never upload or share that build.

## Supabase before going live
- Apply all migrations including `20261208000005_api_grants_and_account_deletion.sql`.
- Dashboard: **Settings > API > Exposed schemas** must include `divitap`. Add `divitap://reset-password` and `divitap://auth-callback` to **Auth > URL Configuration > Redirect URLs**, set the real Site URL, and turn on **Confirm email** (Design 4 handles the check-email step).
- Hosted projects require email confirmation by default; the sign-up screen must tell people to check their inbox.
- Database > Extensions: enable `pg_cron` before applying migration 008 (it schedules the daily cleanup of expired invitations). Check `select * from cron.job` afterwards.

## Play Console checklist
- Store listing: icon 512x512 and feature graphic 1024x500 are in `design/store/` (review them). Add at least 2 phone screenshots.
- Short description (80 chars max), draft: `Split bills and track spending. Payments are captured as you pay.`
- App content: Data safety (use `PLAY_STORE_DECLARATIONS.md`), Financial features declaration (Finance category), content rating, target audience, privacy policy URL, account deletion URL.
- Testing: new personal developer accounts must run a closed test with enough opted-in testers for the required period before they can apply for production. Check the current numbers in Play Console, recruit testers early, and upload the first `bundleRelease` to the closed track, not production.
- Before submitting: host `PRIVACY_POLICY.md` and `DELETE_ACCOUNT.md` (GitHub Pages or any public URL) and fill in the support email in both.
- Target API: React Native 0.88 targets API 36.
