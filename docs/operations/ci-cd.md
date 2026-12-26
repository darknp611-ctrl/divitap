# CI/CD

The repository has four GitHub Actions workflows in [`.github/workflows/`](../../.github/workflows/).

## CI

File: [`ci.yml`](../../.github/workflows/ci.yml)

| Trigger | When |
|---|---|
| `push` | `main` and `phase/**` branches |
| `pull_request` | Pull requests targeting `main` |
| `workflow_dispatch` | Manually from the Actions tab |

### Jobs

**`checks`** runs on Ubuntu with Node.js 22 and a PostgreSQL 17 service container:

1. `npm ci`
2. `npm run lint`
3. `npm run docs:check`
4. `npm run typecheck`
5. `npm run test`
6. Install the `psql` client
7. `bash scripts/test-db.sh` against the Postgres service

**`android-debug-apk`** runs after `checks`:

1. `npm ci`
2. `npx expo prebuild --platform android`
3. `./gradlew :divitap-capture:testDebugUnitTest assembleDebug --no-daemon` (Kotlin tests, then the APK) in `apps/mobile/android`
4. Uploads `divitap-debug-apk` for 7 days

The debug APK is a testing artifact. It is not a public release.

### Reading a failure

- Lint or typecheck: run the same command locally.
- Unit tests: `npm test -- --reporter=verbose`.
- DB tests: make sure `scripts/test-db.sh` has a reachable Postgres `DATABASE_URL` in CI; locally use `npm run test:db` and local Supabase.
- Android build: inspect the Gradle output; prebuild issues are usually fixed with `npx expo prebuild --platform android --clean`.

## Release bundle

File: [`release.yml`](../../.github/workflows/release.yml)

This workflow is **manual only**, runs only from `main`, and repeats lint, types and unit tests first. It uses the
`production` environment: create it under **Settings > Environments** with a required reviewer, or it approves nothing. It builds a signed Android App Bundle (`.aab`) for Google Play.

Input:

- `version_code` — must be higher than the last uploaded build.

Steps:

1. Checkout and install Node.js 22 + JDK 17.
2. `npm ci`.
3. `npx expo prebuild --platform android --clean`.
4. Set `versionCode` in `apps/mobile/android/app/build.gradle`.
5. Restore the upload keystore from `DIVITAP_UPLOAD_KEYSTORE_B64`.
6. `./gradlew bundleRelease --no-daemon` with the upload secrets.
7. Upload `divitap-release-aab` for 14 days.

Required secrets:

| Secret | Purpose |
|---|---|
| `DIVITAP_UPLOAD_KEYSTORE_B64` | Base64-encoded upload keystore |
| `DIVITAP_UPLOAD_STORE_PASSWORD` | Keystore password |
| `DIVITAP_UPLOAD_KEY_ALIAS` | Upload key alias |
| `DIVITAP_UPLOAD_KEY_PASSWORD` | Upload key password |
| `EXPO_PUBLIC_SUPABASE_URL` | Hosted Supabase URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Hosted anon key |

The service-role key is not used by the mobile build and must never be added.

## Code scanning

[`codeql.yml`](../../.github/workflows/codeql.yml) scans the TypeScript on `main`, on pull requests and weekly. Kotlin and Swift are not scanned.

## End-to-end tests

[`e2e.yml`](../../.github/workflows/e2e.yml) runs two offline Maestro flows every night on an emulator. Run the full set locally on the `divitap_test` emulator:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/e2e.ps1
```

See [`.maestro/README.md`](../../.maestro/README.md).

## Branch protection

Recommended for `main`:

- Require the `checks` job to pass.
- Require at least one review.
- Require branches to be up to date before merging.
- Do not allow force pushes.
- Do not allow direct pushes from release automation.

## Related documents

- [`release.md`](release.md)
- [`../engineering/testing.md`](../engineering/testing.md)
- [`../engineering/manual-test-checklist.md`](../engineering/manual-test-checklist.md)
