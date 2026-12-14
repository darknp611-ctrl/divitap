package com.divitap.capture.core

import java.math.BigDecimal
import java.util.Locale

/** Kotlin twin of currencyExponent / formatMinorUnits in packages/core/src/money.ts. Keep the sets in step. */
object MinorUnits {
  private val ZERO_DECIMAL = setOf("BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF")
  private val THREE_DECIMAL = setOf("BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND")

  /** Digits after the decimal point: JPY 0, KWD 3, most 2. */
  fun exponent(currency: String): Int {
    val code = currency.trim().uppercase(Locale.US)
    return if (code in ZERO_DECIMAL) 0 else if (code in THREE_DECIMAL) 3 else 2
  }

  /** "CAD 1234.50", "JPY 1200", "KWD 1.250". */
  fun format(amountMinor: Long, currency: String): String =
    "$currency ${BigDecimal.valueOf(amountMinor, exponent(currency)).toPlainString()}"

  /**
   * Turns a matched amount ("14.50", "1,234.56", "1.234,56", "12 500") into minor units of [currency].
   * The last mark followed by exactly two digits is the decimal mark; other marks group thousands.
   * Returns null when the amount has more decimals than the currency allows (never rounds).
   */
  fun parse(raw: String, currency: String): Long? {
    val clean = raw.replace(" ", "").replace(" ", "").replace(" ", "")
    val decimal = Regex("""[.,](\d{2})$""").find(clean)
    val whole = (if (decimal != null) clean.substring(0, decimal.range.first) else clean).filter { it.isDigit() }
    val frac = decimal?.groupValues?.get(1).orEmpty()
    if (whole.isEmpty()) return null
    val exp = exponent(currency)
    if (frac.trimEnd('0').length > exp) return null
    return try {
      BigDecimal("$whole.${frac.ifEmpty { "0" }}").movePointRight(exp).longValueExact()
    } catch (_: ArithmeticException) {
      null
    }
  }
}
