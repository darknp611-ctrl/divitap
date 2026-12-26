import Foundation

/// Swift twin of MinorUnits.kt and packages/core/src/money.ts. Keep the sets in step.
public enum DiviTapMinorUnits {
  private static let zeroDecimal: Set<String> = [
    "BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
  ]
  private static let threeDecimal: Set<String> = ["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]

  public static func exponent(_ currency: String) -> Int {
    let code = currency.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    return zeroDecimal.contains(code) ? 0 : threeDecimal.contains(code) ? 3 : 2
  }

  /// Major units to minor units, rounded to the currency's smallest unit. Nil when out of range.
  public static func fromMajor(_ amount: Double, currency: String) -> Int64? {
    let scaled = (amount * pow(10, Double(exponent(currency)))).rounded()
    return scaled.isFinite && scaled > 0 && scaled < 9_007_199_254_740_992 ? Int64(scaled) : nil
  }

  /// "1,234.56", "1.234,56" and "12 500": the last mark followed by two digits is the decimal mark.
  public static func parse(_ raw: String, currency: String) -> Int64? {
    let clean = raw.filter { !$0.isWhitespace }
    let hasDecimals = clean.range(of: "[.,][0-9]{2}$", options: .regularExpression) != nil
    let whole = (hasDecimals ? String(clean.dropLast(3)) : clean).filter { $0.isNumber }
    var fraction = hasDecimals ? String(clean.suffix(2)) : ""
    while fraction.hasSuffix("0") { fraction.removeLast() }
    let digits = exponent(currency)
    guard !whole.isEmpty, fraction.count <= digits else { return nil }
    return Int64(whole + fraction.padding(toLength: digits, withPad: "0", startingAt: 0))
  }

  public static func format(_ amountMinor: Int64, currency: String) -> String {
    let value = NSDecimalNumber(mantissa: UInt64(abs(amountMinor)), exponent: Int16(-exponent(currency)), isNegative: amountMinor < 0)
    let formatter = NumberFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.minimumIntegerDigits = 1
    formatter.minimumFractionDigits = exponent(currency)
    formatter.maximumFractionDigits = exponent(currency)
    return "\(currency) \(formatter.string(from: value) ?? value.stringValue)"
  }
}
