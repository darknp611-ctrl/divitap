import CryptoKit
import Foundation

public enum CaptureStatus: String, Codable {
  case DETECTED
  case PENDING
  case POSTED
  case REVERSED
  case REFUNDED
}

public enum UserDecision: String, Codable {
  case UNREVIEWED
  case SHARED
  case PERSONAL
  case IGNORED
}

public struct CaptureRecord: Codable, Equatable {
  public let id: String
  public let fingerprint: String
  public let sourcePackage: String
  public let amountMinor: Int64
  public let currency: String
  public let merchant: String
  public let cardLast4: String?
  public var status: CaptureStatus
  public var decision: UserDecision
  public let linkedCaptureId: String?
  public let confidence: Double
  public let createdAtMs: Int64
  public var updatedAtMs: Int64
}

public struct ParsedCapture {
  public let sourcePackage: String
  public let amountMinor: Int64
  public let currency: String
  public let merchant: String
  public let cardLast4: String?
  public let status: CaptureStatus
  public let confidence: Double
  public let fingerprint: String
  public let timestampMs: Int64
}

/// The part of the signed payload that decides whether it may be used.
private struct SignedConfigHeader: Decodable {
  let version: Int
  let expiresAtMs: Int64
}

public struct SignedConfigEnvelope: Codable {
  public let version: Int
  public let payloadJson: String
  public let signatureHex: String
}

/// App Group shared store for structured capture metadata (raw notification or receipt text is never stored).
public final class DiviTapCaptureStore {
  public static let appGroupIdentifier = "group.com.divitap.app"
  private static let inboxKey = "divitap_capture_inbox_v1"
  private static let configVersionKey = "divitap_parser_config_version_v1"
  private static let configPayloadKey = "divitap_parser_config_payload_v1"
  private static let shortcutsConfiguredKey = "divitap_ios_shortcuts_configured_v1"
  private static let dedupWindowMs: Int64 = 15 * 60 * 1000

  /// Empty until a real key pair exists, so every remote parser update is refused.
  public static let defaultPublicKeyHex = ""

  private let defaults: UserDefaults
  private let lock = NSLock()

  public init(suiteName: String = DiviTapCaptureStore.appGroupIdentifier) {
    self.defaults = UserDefaults(suiteName: suiteName) ?? UserDefaults.standard
  }

  public func listAll() -> [CaptureRecord] {
    lock.lock()
    defer { lock.unlock() }
    guard let data = defaults.data(forKey: Self.inboxKey) else { return [] }
    return (try? JSONDecoder().decode([CaptureRecord].self, from: data)) ?? []
  }

  private func saveAll(_ records: [CaptureRecord]) {
    if let data = try? JSONEncoder().encode(records) {
      defaults.set(data, forKey: Self.inboxKey)
    }
  }

  public static func normalizeMerchant(_ merchant: String) -> String {
    let lower = merchant.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    let cleaned = lower.replacingOccurrences(
      of: "[^a-z0-9]+",
      with: " ",
      options: .regularExpression
    )
    return cleaned.trimmingCharacters(in: .whitespaces)
  }

  public static func computeFingerprint(
    cardLast4: String?,
    amountMinor: Int64,
    currency: String,
    merchant: String,
    timestampMs: Int64
  ) -> String {
    let bucket = timestampMs / dedupWindowMs
    return [
      cardLast4 ?? "nocard",
      String(amountMinor),
      currency.uppercased(),
      normalizeMerchant(merchant),
      String(bucket),
    ].joined(separator: "|")
  }

  @discardableResult
  public func upsert(_ parsed: ParsedCapture) -> CaptureRecord {
    lock.lock()
    defer { lock.unlock() }
    var records = (defaults.data(forKey: Self.inboxKey)
      .flatMap { try? JSONDecoder().decode([CaptureRecord].self, from: $0) }) ?? []

    // The fingerprint holds a 15-minute block, so a repeat just after a boundary has the previous block's one.
    let previousBlock = Self.computeFingerprint(
      cardLast4: parsed.cardLast4,
      amountMinor: parsed.amountMinor,
      currency: parsed.currency,
      merchant: parsed.merchant,
      timestampMs: parsed.timestampMs - Self.dedupWindowMs
    )
    if let idx = records.firstIndex(where: {
      $0.fingerprint == parsed.fingerprint
        || ($0.fingerprint == previousBlock && parsed.timestampMs - $0.createdAtMs < Self.dedupWindowMs)
    }) {
      var existing = records[idx]
      existing.status = parsed.status
      existing.updatedAtMs = parsed.timestampMs
      records[idx] = existing
      saveAll(records)
      return existing
    }

    let created = CaptureRecord(
      id: UUID().uuidString.lowercased(),
      fingerprint: parsed.fingerprint,
      sourcePackage: parsed.sourcePackage,
      amountMinor: parsed.amountMinor,
      currency: parsed.currency,
      merchant: parsed.merchant,
      cardLast4: parsed.cardLast4,
      status: parsed.status,
      decision: .UNREVIEWED,
      linkedCaptureId: nil,
      confidence: parsed.confidence,
      createdAtMs: parsed.timestampMs,
      updatedAtMs: parsed.timestampMs
    )
    records.insert(created, at: 0)
    saveAll(records)
    return created
  }

  @discardableResult
  public func updateDecision(captureId: String, decision: UserDecision) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    var records = (defaults.data(forKey: Self.inboxKey)
      .flatMap { try? JSONDecoder().decode([CaptureRecord].self, from: $0) }) ?? []
    guard let idx = records.firstIndex(where: { $0.id == captureId }) else { return false }
    records[idx].decision = decision
    records[idx].updatedAtMs = Int64(Date().timeIntervalSince1970 * 1000)
    saveAll(records)
    return true
  }

  public func clearAll() {
    lock.lock()
    defer { lock.unlock() }
    defaults.removeObject(forKey: Self.inboxKey)
  }

  public func getParserConfigVersion() -> Int {
    defaults.integer(forKey: Self.configVersionKey)
  }

  public func isShortcutsConfigured() -> Bool {
    defaults.bool(forKey: Self.shortcutsConfiguredKey)
  }

  public func setShortcutsConfigured(_ configured: Bool) {
    defaults.set(configured, forKey: Self.shortcutsConfiguredKey)
  }

  public func verifyAndApplySignedConfig(
    envelopeJson: String,
    publicKeyHex: String = DiviTapCaptureStore.defaultPublicKeyHex
  ) -> (valid: Bool, version: Int, reason: String?) {
    guard !publicKeyHex.isEmpty else {
      return (false, getParserConfigVersion(), "invalid_public_key")
    }
    guard
      let jsonData = envelopeJson.data(using: .utf8),
      let envelope = try? JSONDecoder().decode(SignedConfigEnvelope.self, from: jsonData),
      let keyBytes = Self.hexToData(publicKeyHex),
      let sigBytes = Self.hexToData(envelope.signatureHex),
      let payloadBytes = envelope.payloadJson.data(using: .utf8)
    else {
      return (false, getParserConfigVersion(), "invalid_envelope_or_hex")
    }

    do {
      let publicKey = try Curve25519.Signing.PublicKey(rawRepresentation: keyBytes)
      guard publicKey.isValidSignature(sigBytes, for: payloadBytes) else {
        return (false, getParserConfigVersion(), "invalid_ed25519_signature")
      }
      // Only values inside the signed payload count: envelope.version is not covered by the signature.
      guard let header = try? JSONDecoder().decode(SignedConfigHeader.self, from: payloadBytes) else {
        return (false, getParserConfigVersion(), "invalid_payload")
      }
      guard header.version > getParserConfigVersion() else {
        return (false, getParserConfigVersion(), "version_rollback_rejected")
      }
      guard header.expiresAtMs > Int64(Date().timeIntervalSince1970 * 1000) else {
        return (false, getParserConfigVersion(), "expired")
      }
      defaults.set(header.version, forKey: Self.configVersionKey)
      defaults.set(envelope.payloadJson, forKey: Self.configPayloadKey)
      return (true, header.version, nil)
    } catch {
      return (false, getParserConfigVersion(), "crypto_verification_error")
    }
  }

  private static func hexToData(_ hex: String) -> Data? {
    let trimmed = hex.trimmingCharacters(in: .whitespacesAndNewlines)
    guard trimmed.count % 2 == 0 else { return nil }
    var data = Data(capacity: trimmed.count / 2)
    var idx = trimmed.startIndex
    while idx < trimmed.endIndex {
      let nextIdx = trimmed.index(idx, offsetBy: 2)
      guard let byte = UInt8(trimmed[idx..<nextIdx], radix: 16) else { return nil }
      data.append(byte)
      idx = nextIdx
    }
    return data
  }
}
