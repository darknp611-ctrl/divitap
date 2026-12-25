# Test Plan

## Testing Layers
1. **Lint & Typecheck (`npm run lint`, `npm run typecheck`)**:
   - ESLint + TypeScript strict checks across `packages/core` and `apps/mobile`.
   - Enforces zero React/React Native UI imports inside `packages/core`.
2. **Unit & Property-Based Tests (`npm run test`)**:
   - Vitest + `fast-check` in `packages/core` covering integer-minor-unit money, splits, rounding, balances, dedup, and notification parser accuracy across `tests/fixtures/notifications/`.
3. **Database & Migration Tests (`npm run test:db` / `scripts/test-db.sh`)**:
   - Applies `supabase/migrations/*.sql` from scratch and executes `supabase/tests/*.sql` against Postgres 17.
4. **Android Native & Instrumentation Tests (`./gradlew testDebugUnitTest connectedDebugAndroidTest`)**:
   - Verifies Kotlin `NotificationListenerService` capture, allowlist filtering, parser, dedup, and quick actions (including killed-app / headless delivery) on the `divitap_test` emulator.
5. **Maestro E2E Flows (`scripts/e2e.ps1`)**:
   - Runs `.maestro/` flows against `divitap_test` (API 34 Google APIs) and saves JUnit/artifact results to `test-results/`.
   - **CI note:** GitHub Actions runs lint, typecheck, unit tests, DB tests, and builds/uploads `divitap-debug-apk` on every push; the nightly `e2e.yml` runs the Maestro flows on an emulator, the sync flows against a local Supabase; they can also run locally via `scripts/e2e.ps1` to avoid slow nested-virtualization CI flakes.
6. **Security Checks**:
   - Verify no secrets in git, no service-role key in `apps/mobile`, and no raw notification text stored in logs or database.

## Maestro needs device animations off
The app's live background never rests, and its avatar dot and empty-state halo move for a few seconds. Android UI automation waits for an idle screen, so with animations on Maestro hangs mid-flow or fails before its first step (seen on the Galaxy Tab: 4 flows failed, all 5 passed once animations were off). Before running flows:
`adb shell "settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put global window_animation_scale 0"`
The app reads the transition scale as "reduce motion" and stops its loops. Restore afterward: set the two scales back to 1.0 and `settings delete global animator_duration_scale`.

## A debug build can hold old app code
Gradle remakes the JavaScript bundle only when a file under `apps/mobile` changed. After an edit in `packages/ui` or `packages/core` alone, run `./gradlew :app:createBundleDebugJsAndAssets --rerun` first, or the APK keeps the old code without a warning.

## The bottom bar floats
`scrollUntilVisible` can stop with a button underneath the bottom bar, which then takes the tap. Add a short swipe before the tap, as `phase2_import_i18n.yaml` does.
