export const DEFAULT_EXCHANGE_RATE_MICROS = 1_000_000;
export const SUPPORTED_CURRENCIES = [
  'CAD', 'USD', 'EUR', 'GBP', 'AUD', 'CHF', 'MXN', 'BRL', 'INR', 'IDR', 'JPY', 'AED', 'SAR', 'KWD',
] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

// ISO 4217 minor-unit digits that differ from 2. Amounts are stored in these minor units.
const ZERO_DECIMAL = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
const THREE_DECIMAL = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);

/** Digits after the decimal point for a currency: JPY 0, KWD 3, most 2. */
export function currencyExponent(currency: string): number {
  const code = currency.trim().toUpperCase();
  return ZERO_DECIMAL.has(code) ? 0 : THREE_DECIMAL.has(code) ? 3 : 2;
}

/**
 * Parses what a person types or a notification shows ("1,234.56", "1.234,56", "12,50", "1 200") into
 * integer minor units, without floats. When both "." and "," appear, the last one is the decimal mark.
 * A single mark is the decimal mark if it is the locale's, or if it is not followed by exactly three
 * digits; otherwise it groups thousands. More fraction digits than the currency has is refused, never
 * rounded. Returns null for anything else.
 */
export function parseAmountToMinor(
  raw: string,
  opts: { exponent?: number; decimalSeparator?: '.' | ','; allowNegative?: boolean } = {}
): number | null {
  const exponent = opts.exponent ?? 2;
  let s = raw.trim().replace(/[\s\u00a0\u202f']/g, '');
  const negative = s.startsWith('-');
  if (negative) {
    if (!opts.allowNegative) return null;
    s = s.slice(1);
  }
  if (!/^\d[\d.,]*$/.test(s) || /[.,]$/.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let decimalMark: '.' | ',' | null = null;
  if (lastDot >= 0 && lastComma >= 0) {
    decimalMark = lastDot > lastComma ? '.' : ',';
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? '.' : ',';
    const parts = s.split(mark);
    const groupsOfThree = parts.length > 1 && parts.slice(1).every((p) => p.length === 3);
    decimalMark = parts.length === 2 && (mark === (opts.decimalSeparator ?? '.') || !groupsOfThree) ? mark : null;
    if (!decimalMark && !groupsOfThree) return null;
  }
  const groupMark = decimalMark === '.' ? ',' : decimalMark === ',' ? '.' : null;
  const [intRaw, frac = ''] = decimalMark ? s.split(decimalMark) : [s];
  if (decimalMark && s.split(decimalMark).length !== 2) return null;
  const groups = intRaw.split(groupMark ?? (lastDot >= 0 ? '.' : ','));
  if (groups.length > 1 && groups.slice(1).some((g) => g.length !== 3)) return null;
  const whole = groups.join('');
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(frac) || frac.length > exponent) return null;
  const magnitude = Number(whole) * 10 ** exponent + Number(frac.padEnd(exponent, '0') || '0');
  if (!Number.isSafeInteger(magnitude)) return null;
  return negative && magnitude !== 0 ? -magnitude : magnitude;
}

/** Minor units as a plain major-unit string ("1234.50", JPY "1200"), for inputs and labels. */
export function formatMinorUnits(amountMinor: number, exponent = 2): string {
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(amountMinor));
  if (exponent === 0) return `${sign}${abs}`;
  const scale = 10 ** exponent;
  return `${sign}${Math.floor(abs / scale)}.${String(abs % scale).padStart(exponent, '0')}`;
}

/** Adds thousands separators to the whole part of a plain figure: "1234567.50" -> "1,234,567.50". Display only. */
export function groupThousands(figure: string): string {
  const [whole, frac] = figure.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return frac === undefined ? grouped : `${grouped}.${frac}`;
}

/**
 * Resolves a default 3-letter ISO currency code from a BCP-47 device locale.
 */
export function detectDeviceDefaultCurrency(localeOverride?: string): SupportedCurrency {
  let locale = localeOverride;
  if (!locale) {
    try {
      locale = Intl.DateTimeFormat().resolvedOptions().locale;
    } catch {
      locale = 'en-US';
    }
  }
  const upper = locale.trim().toUpperCase().replaceAll('_', '-');
  if (upper.endsWith('-CA') || upper === 'FR-CA' || upper === 'EN-CA') return 'CAD';
  const byRegion: Record<string, SupportedCurrency> = {
    AU: 'AUD', CH: 'CHF', MX: 'MXN', BR: 'BRL', IN: 'INR', ID: 'IDR', JP: 'JPY', AE: 'AED', SA: 'SAR', KW: 'KWD',
  };
  const region = /-([A-Z]{2})\b/.exec(upper)?.[1];
  if (region && byRegion[region]) return byRegion[region];
  if (upper.endsWith('-GB') || upper === 'EN-GB') return 'GBP';
  if (
    /-(FR|DE|ES|IT|NL|BE|IE|PT|AT|FI|GR|LU)\b/.test(upper) ||
    upper === 'FR' ||
    upper === 'DE'
  ) {
    return 'EUR';
  }
  return 'USD';
}

export interface Money {
  readonly amountMinor: number;
  readonly currency: string;
}

export function createMoney(amountMinor: number, currency: string): Money {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new RangeError(`amountMinor must be a safe integer, received ${amountMinor}`);
  }
  const normalizedCurrency = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
    throw new RangeError(`currency must be a 3-letter ISO code, received "${currency}"`);
  }
  return { amountMinor, currency: normalizedCurrency };
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
  return createMoney(a.amountMinor + b.amountMinor, a.currency);
}

export function subtractMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}`);
  }
  return createMoney(a.amountMinor - b.amountMinor, a.currency);
}

/**
 * Parses a decimal string like "18.50" or "-4.25" into integer minor units without floats.
 */
export function parseMajorToMinorStrict(raw: string, exponent = 2): number | null {
  return parseAmountToMinor(raw, { exponent, allowNegative: true });
}

/**
 * Converts integer minor units using an integer micro-scaled exchange rate
 * (1_000_000 = 1.000000). The rate is per major unit (1 JPY = 0.0067 USD), so the two currency codes
 * supply the decimal shift. Uses BigInt half-up rounding symmetrically around zero.
 */
export function convertAmountMinor(amountMinor: number, exchangeRateMicros: number, from: string, to: string): number {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new RangeError(`amountMinor must be a safe integer, received ${amountMinor}`);
  }
  if (!Number.isSafeInteger(exchangeRateMicros) || exchangeRateMicros <= 0) {
    throw new RangeError(`exchangeRateMicros must be positive safe integer, received ${exchangeRateMicros}`);
  }
  const shift = currencyExponent(to) - currencyExponent(from);
  if (amountMinor === 0 || (exchangeRateMicros === DEFAULT_EXCHANGE_RATE_MICROS && shift === 0)) {
    return amountMinor;
  }
  const sign = amountMinor < 0 ? -1n : 1n;
  const numerator = BigInt(Math.abs(amountMinor)) * BigInt(exchangeRateMicros) * 10n ** BigInt(Math.max(shift, 0));
  const denominator = 1_000_000n * 10n ** BigInt(Math.max(-shift, 0));
  const converted = (numerator + denominator / 2n) / denominator;
  const result = Number(sign * converted);
  if (!Number.isSafeInteger(result)) {
    throw new RangeError('Converted amount exceeds MAX_SAFE_INTEGER');
  }
  return result;
}

export function convertMoney(
  money: Money,
  targetCurrency: string,
  exchangeRateMicros: number
): Money {
  const normalizedTarget = targetCurrency.trim().toUpperCase();
  if (normalizedTarget === money.currency) {
    return createMoney(money.amountMinor, normalizedTarget);
  }
  return createMoney(convertAmountMinor(money.amountMinor, exchangeRateMicros, money.currency, normalizedTarget), normalizedTarget);
}

/** "$10.00", but "Fr 10.00": only a symbol made of letters needs a space. */
export function withSymbol(symbol: string, figure: string): string {
  return /\p{L}$/u.test(symbol) ? `${symbol} ${figure}` : `${symbol}${figure}`;
}
