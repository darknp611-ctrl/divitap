import ExpoModulesCore
import Foundation
import Security
import UIKit

public final class DiviTapCaptureModule: Module {
  private let store = DiviTapCaptureStore()

  public func definition() -> ModuleDefinition {
    Name("DiviTapCapture")

    Function("isDebugBuild") { () -> Bool in
      #if DEBUG
      return true
      #else
      return false
      #endif
    }

    // iOS does not expose Android NotificationListenerService; Shortcuts & Share Sheet are used instead.
    Function("isNotificationAccessEnabled") { () -> Bool in
      self.store.isShortcutsConfigured()
    }

    Function("openNotificationAccessSettings") { () -> Bool in
      if let url = URL(string: "shortcuts://") {
        DispatchQueue.main.async {
          UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return true
      }
      return false
    }

    Function("isTestPackageAllowed") { () -> Bool in
      false
    }

    Function("setTestPackageAllowed") { (_: Bool) -> Bool in
      false
    }

    Function("getPendingInbox") { () -> [[String: Any?]] in
      self.store.listAll().map { r in
        [
          "id": r.id,
          "fingerprint": r.fingerprint,
          "sourcePackage": r.sourcePackage,
          "amountMinor": Double(r.amountMinor),
          "currency": r.currency,
          "merchant": r.merchant,
          "cardLast4": r.cardLast4,
          "status": r.status.rawValue,
          "decision": r.decision.rawValue,
          "linkedCaptureId": r.linkedCaptureId,
          "confidence": r.confidence,
          "createdAtMs": Double(r.createdAtMs),
          "updatedAtMs": Double(r.updatedAtMs),
        ]
      }
    }

    Function("applyDecision") { (captureId: String, decision: String) -> Bool in
      guard let parsed = UserDecision(rawValue: decision.uppercased()) else { return false }
      return self.store.updateDecision(captureId: captureId, decision: parsed)
    }

    Function("clearInbox") { () -> Bool in
      self.store.clearAll()
      return true
    }

    Function("generateRandomHexKey") { () -> String in
      var bytes = [UInt8](repeating: 0, count: 32)
      let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
      if status == errSecSuccess {
        return bytes.map { String(format: "%02x", $0) }.joined()
      }
      // The system generator, never a shorter or guessable key.
      var generator = SystemRandomNumberGenerator()
      return (0..<32).map { _ in String(format: "%02x", UInt8.random(in: .min ... .max, using: &generator)) }.joined()
    }

    Function("getParserConfigVersion") { () -> Int in
      self.store.getParserConfigVersion()
    }

    Function("applySignedParserConfig") { (envelopeJson: String) -> [String: Any] in
      let outcome = self.store.verifyAndApplySignedConfig(envelopeJson: envelopeJson)
      if outcome.valid {
        return ["valid": true, "version": outcome.version]
      }
      return ["valid": false, "reason": outcome.reason ?? "invalid_signature"]
    }

    Function("setShortcutsConfigured") { (configured: Bool) -> Bool in
      self.store.setShortcutsConfigured(configured)
      return true
    }

    Function("ingestStructuredPayment") {
      (amountMinor: Int, currency: String, merchant: String, cardLast4: String?, source: String) -> [String: Any] in
      let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
      let normalizedCurr = currency.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
      let cleanMerchant = merchant.trimmingCharacters(in: .whitespacesAndNewlines)
      let parsed = ParsedCapture(
        sourcePackage: source,
        amountMinor: Int64(amountMinor),
        currency: normalizedCurr.isEmpty ? "USD" : normalizedCurr,
        merchant: cleanMerchant.isEmpty ? "Unknown Merchant" : cleanMerchant,
        cardLast4: cardLast4,
        status: .POSTED,
        confidence: 0.98,
        fingerprint: DiviTapCaptureStore.computeFingerprint(
          cardLast4: cardLast4,
          amountMinor: Int64(amountMinor),
          currency: normalizedCurr,
          merchant: cleanMerchant,
          timestampMs: nowMs
        ),
        timestampMs: nowMs
      )
      let record = self.store.upsert(parsed)
      return [
        "id": record.id,
        "amountMinor": Int(record.amountMinor),
        "currency": record.currency,
        "merchant": record.merchant,
      ]
    }

    AsyncFunction("scanTotalOnlyReceipt") { (imageUri: String, promise: Promise) in
      // URL also decodes %20 and other escaped characters in the file name.
      let cleanPath = URL(string: imageUri).flatMap { $0.isFileURL ? $0.path : nil } ?? imageUri
      guard let image = UIImage(contentsOfFile: cleanPath) else {
        promise.resolve(["ok": false, "reason": "image_load_failed"])
        return
      }
      DiviTapReceiptParser.recognizeTotalOnly(image: image) { parsed in
        guard let parsed else {
          promise.resolve(["ok": false, "reason": "no_total_found"])
          return
        }
        let record = self.store.upsert(parsed)
        promise.resolve([
          "ok": true,
          "id": record.id,
          "amountMinor": Int(record.amountMinor),
          "currency": record.currency,
          "merchant": record.merchant,
        ])
      }
    }
  }
}
