import Foundation
import UIKit
import Vision

/// On-device total-only receipt parser. Discards raw OCR/share-sheet text immediately after extraction.
public enum DiviTapReceiptParser {
  private static let totalLineRegex = try! NSRegularExpression(
    pattern: "\\b(?:grand\\s+total|total\\s+ttc|total\\s+due|amount\\s+due|balance\\s+due|net\\s+[àa]\\s+payer|montant\\s+total|total)\\b",
    options: [.caseInsensitive]
  )
  private static let excludedLineRegex = try! NSRegularExpression(
    pattern: "\\b(?:subtotal|sub-total|sous-total|tax|tps|tvq|gst|hst|tip)\\b",
    options: [.caseInsensitive]
  )
  private static let amountRegex = try! NSRegularExpression(
    pattern: "(?:(CA\\$|CAD|US\\$|USD|\\$|£|GBP|€|EUR)\\s*([0-9]+(?:[.,][0-9]{2}))|([0-9]+(?:[.,][0-9]{2}))\\s*(€|EUR|£|GBP|\\$\\s*CAD|CAD|\\$|USD))",
    options: [.caseInsensitive]
  )
  private static let last4Regex = try! NSRegularExpression(
    pattern: "(?:•{2,4}|\\*|ending in|card|carte)\\s*(\\d{4})\\b",
    options: [.caseInsensitive]
  )

  public static func parseTotalOnly(
    rawText: String,
    sourcePackage: String = "receipt_total_scan",
    timestampMs: Int64 = Int64(Date().timeIntervalSince1970 * 1000),
    fallbackCurrency: String = "USD"
  ) -> ParsedCapture? {
    let trimmed = rawText.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }

    let lines = trimmed
      .components(separatedBy: .newlines)
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }

    var bestAmountMinor: Int64?
    var bestCurrency = fallbackCurrency
    var bestConfidence = 0.72

    for i in stride(from: lines.count - 1, through: 0, by: -1) {
      let line = lines[i]
      if matches(totalLineRegex, in: line) && !matches(excludedLineRegex, in: line) {
        if let parsed = extractAmount(from: line, fullText: trimmed, fallback: fallbackCurrency) {
          bestAmountMinor = parsed.amountMinor
          bestCurrency = parsed.currency
          bestConfidence = 0.92
          break
        }
        if i + 1 < lines.count,
           let nextParsed = extractAmount(from: lines[i + 1], fullText: trimmed, fallback: fallbackCurrency) {
          bestAmountMinor = nextParsed.amountMinor
          bestCurrency = nextParsed.currency
          bestConfidence = 0.88
          break
        }
      }
    }

    if bestAmountMinor == nil {
      for line in lines {
        if let parsed = extractAmount(from: line, fullText: trimmed, fallback: fallbackCurrency),
           parsed.amountMinor > (bestAmountMinor ?? 0) {
          bestAmountMinor = parsed.amountMinor
          bestCurrency = parsed.currency
          bestConfidence = 0.72
        }
      }
    }

    guard let amountMinor = bestAmountMinor, amountMinor > 0 else { return nil }

    let merchant = extractMerchant(from: lines)
    let cardLast4 = extractLast4(from: trimmed)
    let fingerprint = DiviTapCaptureStore.computeFingerprint(
      cardLast4: cardLast4,
      amountMinor: amountMinor,
      currency: bestCurrency,
      merchant: merchant,
      timestampMs: timestampMs
    )

    return ParsedCapture(
      sourcePackage: sourcePackage,
      amountMinor: amountMinor,
      currency: bestCurrency,
      merchant: merchant,
      cardLast4: cardLast4,
      status: .POSTED,
      confidence: bestConfidence,
      fingerprint: fingerprint,
      timestampMs: timestampMs
    )
  }

  public static func recognizeTotalOnly(
    image: UIImage,
    sourcePackage: String = "receipt_total_scan",
    completion: @escaping (ParsedCapture?) -> Void
  ) {
    guard let cgImage = image.cgImage else {
      completion(nil)
      return
    }
    let request = VNRecognizeTextRequest { req, _ in
      let observations = (req.results as? [VNRecognizedTextObservation]) ?? []
      let lines = observations.compactMap { $0.topCandidates(1).first?.string }
      let joined = lines.joined(separator: "\n")
      let parsed = parseTotalOnly(rawText: joined, sourcePackage: sourcePackage)
      // `joined` goes out of scope immediately and is never written to disk or logged.
      completion(parsed)
    }
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false

    DispatchQueue.global(qos: .userInitiated).async {
      let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
      try? handler.perform([request])
    }
  }

  private static func matches(_ regex: NSRegularExpression, in text: String) -> Bool {
    let range = NSRange(text.startIndex..<text.endIndex, in: text)
    return regex.firstMatch(in: text, options: [], range: range) != nil
  }

  private static func extractAmount(
    from line: String,
    fullText: String,
    fallback: String
  ) -> (amountMinor: Int64, currency: String)? {
    let range = NSRange(line.startIndex..<line.endIndex, in: line)
    guard let m = amountRegex.firstMatch(in: line, options: [], range: range) else { return nil }

    let rawAmount: String
    let rawCurr: String
    if let r2 = Range(m.range(at: 2), in: line) {
      rawAmount = String(line[r2])
      rawCurr = Range(m.range(at: 1), in: line).map { String(line[$0]) } ?? "$"
    } else if let r3 = Range(m.range(at: 3), in: line) {
      rawAmount = String(line[r3])
      rawCurr = Range(m.range(at: 4), in: line).map { String(line[$0]) } ?? "$"
    } else {
      return nil
    }

    let normalized = rawAmount.replacingOccurrences(of: ",", with: ".")
    let parts = normalized.split(separator: ".")
    guard let whole = Int64(parts.first ?? "") else { return nil }
    let fracStr = parts.count > 1 ? String(parts[1]).padding(toLength: 2, withPad: "0", startingAt: 0) : "00"
    guard let frac = Int64(fracStr.prefix(2)) else { return nil }
    let minor = whole * 100 + frac
    guard minor > 0 else { return nil }

    return (minor, resolveCurrency(rawCurr, fullText: fullText, fallback: fallback))
  }

  private static func resolveCurrency(_ token: String, fullText: String, fallback: String) -> String {
    let upper = token.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    if upper == "CA$" || upper == "CAD" || upper == "$ CAD" { return "CAD" }
    if upper == "US$" || upper == "USD" { return "USD" }
    if upper == "€" || upper == "EUR" { return "EUR" }
    if upper == "£" || upper == "GBP" { return "GBP" }
    if upper == "$" {
      if fullText.range(of: "\\bCAD\\b", options: [.regularExpression, .caseInsensitive]) != nil {
        return "CAD"
      }
      return fallback.uppercased()
    }
    return fallback.uppercased()
  }

  private static func extractMerchant(from lines: [String]) -> String {
    for line in lines {
      if line.count < 2 || line.count > 48 { continue }
      if matches(totalLineRegex, in: line) || matches(excludedLineRegex, in: line) { continue }
      if matches(amountRegex, in: line) { continue }
      if line.range(of: "^[0-9\\s\\-/:.,]+$", options: .regularExpression) != nil { continue }
      if line.range(of: "^(?:receipt|reçu|date|card|visa|mastercard|thank you|merci)", options: [.regularExpression, .caseInsensitive]) != nil {
        continue
      }
      return line
    }
    return "Receipt Merchant"
  }

  private static func extractLast4(from text: String) -> String? {
    let range = NSRange(text.startIndex..<text.endIndex, in: text)
    guard let m = last4Regex.firstMatch(in: text, options: [], range: range),
          let r1 = Range(m.range(at: 1), in: text)
    else { return nil }
    return String(text[r1])
  }
}
