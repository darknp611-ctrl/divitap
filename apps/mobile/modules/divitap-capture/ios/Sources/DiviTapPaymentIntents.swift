import AppIntents
import Foundation

@available(iOS 17.0, *)
public struct RecordDiviTapPaymentIntent: AppIntent {
  public static var title: LocalizedStringResource = "Record Payment in DiviTap"
  public static var description = IntentDescription(
    "Queues a structured payment into your on-device DiviTap Pending Inbox. Never creates shared debt without confirmation."
  )
  public static var openAppWhenRun: Bool = false

  @Parameter(title: "Amount (major units, e.g. 24.50)")
  public var amount: Double

  @Parameter(title: "Currency (ISO 3-letter, e.g. USD)", default: "USD")
  public var currency: String

  @Parameter(title: "Merchant")
  public var merchant: String

  @Parameter(title: "Card Last 4 (optional)")
  public var cardLast4: String?

  public init() {}

  public func perform() async throws -> some IntentResult & ProvidesDialog {
    let amountMinor = Int64((amount * 100.0).rounded())
    guard amountMinor > 0 else {
      return .result(dialog: "Amount must be greater than zero.")
    }

    let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
    let normalizedCurrency = currency.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    let cleanMerchant = merchant.trimmingCharacters(in: .whitespacesAndNewlines)
    let store = DiviTapCaptureStore()
    store.setShortcutsConfigured(true)

    let parsed = ParsedCapture(
      sourcePackage: "ios_shortcuts_wallet",
      amountMinor: amountMinor,
      currency: normalizedCurrency.isEmpty ? "USD" : normalizedCurrency,
      merchant: cleanMerchant.isEmpty ? "Wallet Payment" : cleanMerchant,
      cardLast4: cardLast4,
      status: .POSTED,
      confidence: 0.98,
      fingerprint: DiviTapCaptureStore.computeFingerprint(
        cardLast4: cardLast4,
        amountMinor: amountMinor,
        currency: normalizedCurrency,
        merchant: cleanMerchant,
        timestampMs: nowMs
      ),
      timestampMs: nowMs
    )
    let record = store.upsert(parsed)
    return .result(
      dialog: "Queued \(record.currency) \(String(format: "%.2f", Double(record.amountMinor) / 100.0)) at \(record.merchant) to your DiviTap Pending Inbox."
    )
  }
}

@available(iOS 17.0, *)
public struct DiviTapShortcutsProvider: AppShortcutsProvider {
  public static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: RecordDiviTapPaymentIntent(),
      phrases: [
        "Record payment in \(.applicationName)",
        "Log expense in \(.applicationName)",
      ],
      shortTitle: "Record Payment",
      systemImageName: "creditcard.fill"
    )
  }
}
