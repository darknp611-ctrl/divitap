# DiviTap iOS Build, Extensions & TestFlight Guide (Phase 3)

Because the main development environment runs on Windows, the iOS Swift native module and extensions live in `apps/mobile/modules/divitap-capture/ios/` and must be compiled and verified on a **macOS host with Xcode 15+ and iOS 17+ SDK**.

## 1. Included iOS Native Components
- `apps/mobile/modules/divitap-capture/ios/DiviTapCapture.podspec` — Expo Modules Core CocoaPod linking `Vision`, `CryptoKit`, `Security`, `AppIntents`, and `WidgetKit`.
- `Sources/DiviTapCaptureStore.swift` — App Group (`group.com.divitap.app`) shared store with 15-minute fingerprint deduplication and `CryptoKit` `Curve25519` Ed25519 signed remote parser config verification (zero raw notification or receipt text persisted).
- `Sources/DiviTapReceiptParser.swift` — On-device total-only receipt parser + Apple `Vision` (`VNRecognizeTextRequest`) wrapper that discards OCR strings immediately after extracting total, currency, merchant, and optional card last 4 digits.
- `Sources/DiviTapCaptureModule.swift` — Expo native bridge exposing `getPendingInbox`, `applyDecision`, `ingestStructuredPayment`, `scanTotalOnlyReceipt`, `generateRandomHexKey` (`SecRandomCopyBytes`), and `applySignedParserConfig`.
- `Sources/DiviTapPaymentIntents.swift` — `RecordDiviTapPaymentIntent` (`AppIntents`, `iOS 17+`) and `DiviTapShortcutsProvider` for Wallet Tap-to-Pay Transaction automations, Siri, and Action Button.
- `Sources/DiviTapLockScreenWidget.swift` — `WidgetKit` Lock Screen `accessoryCircular` and `accessoryRectangular` quick-capture widget linking to `divitap://capture?source=lockscreen_widget`.
- `Sources/DiviTapShareReceiptViewController.swift` — iOS Share Extension (`NSExtension`) extracting total-only fields from shared receipt images or text into the App Group Pending Inbox.

## 2. Generating & Building on macOS
```bash
npm ci
cd apps/mobile
npx expo prebuild --platform ios --clean
cd ios && pod install && cd ..
npx expo run:ios --configuration Release
```

## 3. Xcode Targets Checklist (App Group + Extensions)
1. Enable **App Groups** (`group.com.divitap.app`) on the main `DiviTap` app target, the WidgetKit Extension target, and the Share Extension target.
2. Add `DiviTapLockScreenWidget.swift` + `DiviTapCaptureStore.swift` to the **WidgetKit Extension** target (`@main` WidgetBundle).
3. Add `DiviTapShareReceiptViewController.swift`, `DiviTapReceiptParser.swift`, and `DiviTapCaptureStore.swift` to the **Share Extension** target with `NSExtensionActivationSupportsImageWithMaxCount = 1` and `NSExtensionActivationSupportsText = YES`.
4. Verify `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, and `divitap://` URL scheme in `Info.plist` (auto-applied by `apps/mobile/plugins/withDiviTapCapture.js`).

## 4. Physical iPhone Manual Verification (Honest Best-Effort Capture)
1. Install the Xcode / TestFlight build on a physical iPhone (iOS 17+).
2. Open **Apple Shortcuts -> Automation -> + -> Transaction** (Wallet), choose a supported card, select **Run Immediately**, and bind **Record Payment in DiviTap** (`RecordDiviTapPaymentIntent`).
3. Tap to pay with the iPhone locked and DiviTap closed; verify the payment lands in **Pending Inbox** as `UNREVIEWED` without creating any shared debt.
4. Test **Action Button** / **Lock Screen Widget** quick capture and **Share Sheet** receipt image import (verify only total, currency, and merchant are stored).
5. Inspect **Settings -> Capture Health & Receipt Scan** and record real capture rates per bank/card honestly before public App Store submission.
