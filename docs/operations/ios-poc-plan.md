# DiviTap iOS PoC Plan (Phase 3 Design — No iOS Build in Phase 0)

## Scope & Honesty Note
This project is being built Android-first on Windows. **No iOS build, Xcode compilation, or Apple simulator testing is performed in Phase 0.** iOS capture has stricter OS constraints than Android (no third-party `NotificationListenerService` equivalent), so DiviTap's iOS capture strategy relies on user-initiated Apple ecosystem hooks rather than background notification sniffing.

## Proposed Architecture (Phase 3)
1. **App Intents & Shortcuts Automation (`AppIntent`):**
   - Expose a `RecordDiviTapPaymentIntent` taking `amount`, `currency`, `merchant`, and `cardLast4` (matching `@divitap/core` integer minor units).
   - Provide pre-built Apple **Shortcuts** automations triggered by **Wallet / Tap to Pay Transaction** events (available on iOS 17+ for Apple Card / Apple Cash / eligible Wallet cards).
   - Shortcut passes structured fields directly into DiviTap's local SQLite Pending Inbox (no raw notification text stored).
2. **Lock Screen Widget & Action Button:**
   - Provide a quick-capture Lock Screen widget (`WidgetKit`) and Action Button shortcut (`RecordDiviTapPaymentIntent`) for cards/banks that do not trigger Wallet transaction automations.
3. **Share-Sheet Import & Total-Only Receipt Scan:**
   - Accept shared bank receipt text/PDFs via an iOS Share Extension (`NSExtensionActivationRule`) and parse only the total, currency, and merchant on-device via Apple Vision (`VNRecognizeTextRequest`), discarding raw text immediately after parsing.
4. **Capture-Health Screen:**
   - Show explicit automation status and missed-capture warnings honestly in-app ("Best-effort capture; Apple Shortcuts automations may require confirmation depending on bank/card").

## Manual Test Steps on a Real iPhone (Phase 3)
1. Install the TestFlight / Xcode dev build on a physical iPhone (iOS 17+).
2. Open Apple **Shortcuts → Automation → + → Transaction** (Wallet), choose a supported card, and bind **Run Immediately** to DiviTap's `RecordDiviTapPaymentIntent`.
3. Make a real Apple Pay purchase with the phone locked and DiviTap closed; verify the capture arrives in DiviTap's Pending Inbox with correct integer minor units, currency, and merchant.
4. Make a purchase using a non-Wallet card and test the Action Button / Lock Screen widget fallback and Share Sheet receipt import.
5. Measure and document real capture success rate per bank/card honestly before public iOS release.
