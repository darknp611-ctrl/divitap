import {
  currencyExponent,
  formatMinorUnits,
  parseAmountToMinor,
  resolveEffectiveExpenses,
  type LedgerEntry,
} from '@divitap/core';

/** Languages that write 12,50 rather than 12.50. */
const COMMA_DECIMAL = new Set(['fr', 'de', 'es', 'pt-BR', 'id']);

/**
 * Parses a typed amount into integer minor units for `currency` (no floats). Accepts "1,234.56",
 * "1.234,56" and "12,50"; the app language decides a lone "1.234". Null when empty or invalid.
 */
export function parseMajorToMinor(raw: string, currency = 'USD', locale?: string): number | null {
  return parseAmountToMinor(raw, {
    exponent: currencyExponent(currency),
    decimalSeparator: locale && COMMA_DECIMAL.has(locale) ? ',' : '.',
  });
}

/**
 * Minor units as a plain major-unit string with the currency's own decimals ("24.50", JPY "1200").
 * Pass the locale when it fills a field: parseMajorToMinor reads "12.500" as 12500 in German.
 */
export function formatMinorPlain(amountMinor: number, currency = 'USD', locale?: string): string {
  const text = formatMinorUnits(amountMinor, currencyExponent(currency));
  return locale && COMMA_DECIMAL.has(locale) ? text.replace('.', ',') : text;
}

export function currentMonthKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function monthKeyFromMs(tsMs: number): string {
  return currentMonthKey(tsMs);
}

/**
 * Computes the user's share of non-deleted shared expenses for a given month and currency.
 */
export function computeUserSharedShareForMonth(
  entries: readonly LedgerEntry[],
  userId: string,
  monthKey: string,
  currency: string
): number {
  const targetCurrency = currency.toUpperCase();
  let sum = 0;
  for (const resolved of resolveEffectiveExpenses(entries)) {
    if (resolved.isDeleted) continue;
    const e = resolved.effectiveEntry;
    if (e.currency.toUpperCase() !== targetCurrency) continue;
    if (monthKeyFromMs(e.createdAtMs) !== monthKey) continue;
    const share = e.splits.find((s) => s.participantId === userId);
    if (share) {
      sum += share.shareMinor;
    }
  }
  return sum;
}

export function createUuidV4(): string {
  // RFC 4122 v4 for row ids only. Not a secret: share tokens and keys come from secureRandomHex.
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i += 1) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += '-';
    } else if (i === 14) {
      out += '4';
    } else if (i === 19) {
      const r = Math.floor(Math.random() * 4) + 8;
      out += hex[r];
    } else {
      out += hex[Math.floor(Math.random() * 16)];
    }
  }
  return out;
}
