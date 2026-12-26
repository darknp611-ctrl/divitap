# OTA updates (EAS Update)

## What is already configured (no change made in W5)
- `apps/mobile/app.json`: `updates.url` (EAS project `d4d2ee75-...`), `checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0`, and `runtimeVersion: { policy: "appVersion" }`. `expo-updates` is a dependency.
- `apps/mobile/eas.json`: build profile `preview` uses channel `preview`, environment `preview`; `production` uses channel `production`, environment `production`.
- Result: a build only ever receives updates published to its own channel, and only if `expo.version` matches.

## Branches and channels
`eas update --channel <name>` publishes to a branch of the same name. Keep two: **`preview`** (friends' APKs, testing) and **`production`** (Play Store build). Always publish to `preview` first, test on a real phone, then publish the same commit to `production`.

```
cd apps/mobile
npx eas-cli update --channel preview    --environment preview    --message "what changed"
npx eas-cli update --channel production --environment production --message "what changed"
```
(Requires `eas login` by the user. W5 ran no `eas` command.)

## When an update is NOT enough
Native changes (Kotlin, `app.json` plugins, new native library) need a new build and a bumped `expo.version`/`versionCode` (see `release.md`). Never publish a JavaScript update that needs native code the installed build lacks: it crashes at start. Because the policy is `appVersion`, bumping the version keeps old builds on old JS, which is the safety net.

## Rollback procedure
1. Find the bad update: `npx eas-cli update:list --branch production`.
2. Fastest: republish the last good one: `npx eas-cli update:republish --branch production` and choose the previous group. Or `npx eas-cli update:rollback` to roll back to the embedded build bundle.
3. Phones fetch it on next app open and use it from the launch after that (`ON_LOAD` plus `fallbackToCacheTimeout: 0`), so expect a delay of one to two launches.
4. Confirm on a phone that the app shows the previous behaviour. Record in `docs/product/decisions.md`.
5. Fix forward on a branch, test on `preview`, publish again.
Command names come from EAS CLI documentation as known to the author; confirm with `npx eas-cli update --help` since flags change between versions.

## Rules
- No database migration and OTA update in one step without checking that the old app version still works against the new schema (apps in the field are one launch behind).
- Do not store secrets in `EXPO_PUBLIC_*` variables beyond the anon key.
- Free-tier limits on updates: check current Expo pricing (`upgrade-triggers.md`).
