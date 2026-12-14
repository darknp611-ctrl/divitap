# Decisions

## 2026-12-08 — React Native Setup: Expo Prebuild (`debuggableVariants = []`) + Local Expo Kotlin Module
- **Decision:** Use **Expo (`expo prebuild --platform android`)** with a local Expo/React Native Kotlin module (`apps/mobile/modules/divitap-capture`), a config plugin (`apps/mobile/plugins/withDiviTapCapture.js`), and `debuggableVariants = []` in Gradle (embedding the Hermes/JS bundle directly into `app-debug.apk` rather than requiring `expo-dev-client` + Metro).
- **Why:**
  1. **Custom Kotlin support:** Expo Go cannot run custom native Kotlin `NotificationListenerService`, `BroadcastReceiver`, or notification quick actions. Expo `prebuild` generates standard `android/` Gradle projects where custom Kotlin modules and `AndroidManifest.xml` service declarations work identically to bare React Native.
  2. **Standalone CI & offline testing:** Embedding the JS bundle into `app-debug.apk` ensures both Maestro E2E on `divitap_test` and the CI-built APK tested manually on a physical Samsung phone without a USB cable launch directly into the app without needing a Metro dev server.
  3. **Clean separation:** Placing our Android capture service, parser, dedup, quick actions, and instrumentation tests inside a local native module + Expo config plugin ensures `npx expo prebuild --clean` stays reproducible without overwriting custom Kotlin code.

## 2026-12-08 — Monorepo & Test Tooling
- **Decision:** npm workspaces (`apps/mobile`, `packages/core`, `packages/ui`) with TypeScript, ESLint, and Vitest (+ `fast-check` for property-based money/split tests).
- **Why:** `packages/core` stays pure TypeScript with zero UI/React Native imports (`AGENTS.md`), letting unit and property-based tests run in milliseconds in CI without needing an Android runtime.

## 2026-12-08 — Windows CMake Path Limit & Editable Design System (`@divitap/ui`)
- **Decision:** Keep `react-native-svg` + `lucide-react-native` and set `buildStagingDirectory` to `C:/jc` on Windows plus `-DCMAKE_OBJECT_PATH_MAX=160` in `apps/mobile/plugins/withDiviTapCapture.js`. Store all UI tokens in `design/tokens.json` and generate `packages/ui/src/theme/tokens.ts` via `npm run design:build`.
- **Why:** `rnsvg` CMake object paths exceeded Windows' 260-character `MAX_PATH` inside `Project DiviTap\apps\mobile\android\app\.cxx`; `CMAKE_OBJECT_PATH_MAX=160` fixes native Windows builds without relocating the workspace or breaking Expo autolinking. Single-source tokens prevent hardcoded styling drift across screens.
