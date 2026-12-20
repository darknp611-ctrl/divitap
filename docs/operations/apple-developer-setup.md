# Apple Developer setup checklist

Needed before any iPhone build can run on a real device or reach TestFlight. The code side (Swift App Intents, lock-screen widget, receipt parser, capture store) is in `apps/mobile/modules/divitap-capture/ios/`. It has never been compiled by this project's tooling: Windows cannot build Swift, so a Mac or an EAS build must prove it.

1. **Enroll** in the Apple Developer Program (paid, yearly, with your own payment). Use an individual or organization account; organization needs a D-U-N-S number.
2. **App Store Connect:** create the app record (bundle id `com.divitap.app`), add name, subtitle, category, age rating, support URL, privacy policy URL (from `docs/legal/`, after lawyer review).
3. **Privacy labels:** answer from `docs/legal/app-store-privacy-labels.md` once reviewed.
4. **Expo / EAS:** `npx eas-cli login`, then `npx eas-cli build -p ios --profile simulator` first (free, proves the Swift compiles, no Apple account needed).
5. **Signing:** `npx eas-cli credentials` lets EAS create the distribution certificate and provisioning profile for you after step 1.
6. **Capabilities:** App Intents and the widget need no special entitlement; confirm the App Group id in `DiviTapCaptureStore.swift` matches the one created in the developer portal.
7. **TestFlight:** `npx eas-cli build -p ios --profile production`, then `npx eas-cli submit -p ios`. Add yourself as an internal tester.
8. **Verify on a real iPhone:** run the Shortcuts guide in the app, create the Message automation, send yourself a bank-style text, confirm one capture appears in the Item box and that it needs your confirmation.
