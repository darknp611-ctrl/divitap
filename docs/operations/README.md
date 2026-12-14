# Operations

This folder is for the people who ship DiviTap.

## Environments

| Environment | Purpose | Notes |
|---|---|---|
| Local | Development and tests | Local Supabase via Docker; debug APK |
| CI | Every push and pull request | Lint, typecheck, unit tests, DB tests, debug APK artifact |
| Release | Google Play bundle | Manual workflow; signed AAB; maintainer approval |

## Release path

1. Confirm [`../engineering/handoff.md`](../engineering/handoff.md) and [`../engineering/manual-test-checklist.md`](../engineering/manual-test-checklist.md) are up to date.
2. Run the verification suite locally.
3. Update the version in `apps/mobile/app.json` if needed.
4. Run the **Release bundle** workflow with the next `versionCode`.
5. Download the signed `.aab` artifact.
6. Upload to Google Play and complete the store checklist.
7. Record the release in [`../engineering/progress-log.md`](../engineering/progress-log.md).

## Documents

| Document | Purpose |
|---|---|
| [`ci-cd.md`](ci-cd.md) | What CI and the release workflow do |
| [`release.md`](release.md) | Step-by-step Google Play release guide |
| [`play-store-declarations.md`](play-store-declarations.md) | Play Console declarations |
| [`ios-build-and-testflight.md`](ios-build-and-testflight.md) | iOS build and TestFlight guide |
| [`ios-poc-plan.md`](ios-poc-plan.md) | iOS proof-of-concept plan |

## Secrets

Never put secret values in this folder. The release workflow expects these repository secrets:

- `DIVITAP_UPLOAD_KEYSTORE_B64`
- `DIVITAP_UPLOAD_STORE_PASSWORD`
- `DIVITAP_UPLOAD_KEY_ALIAS`
- `DIVITAP_UPLOAD_KEY_PASSWORD`
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

The service-role key is never a mobile secret and must never be added here.
