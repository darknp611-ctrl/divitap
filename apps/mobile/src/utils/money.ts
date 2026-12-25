import { currencyExponent, formatMinorUnits, groupThousands, withSymbol } from '@divitap/core';

/** The 14 display currencies from the mockups' currency sheet. */
export const CURRENCY_OPTIONS: ReadonlyArray<{ code: string; symbol: string; label: string }> = [
  { code: 'CAD', symbol: '$', label: 'Canadian' },
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'GBP', symbol: '£', label: 'Pound' },
  { code: 'AUD', symbol: 'A$', label: 'Australian' },
  { code: 'CHF', symbol: 'Fr', label: 'Swiss Franc' },
  { code: 'MXN', symbol: 'MX$', label: 'Mexican Peso' },
  { code: 'BRL', symbol: 'R$', label: 'Real' },
  { code: 'INR', symbol: '₹', label: 'Rupee' },
  { code: 'IDR', symbol: 'Rp', label: 'Rupiah' },
  { code: 'JPY', symbol: '¥', label: 'Yen' },
  { code: 'AED', symbol: 'د.إ', label: 'Dirham' },
  { code: 'SAR', symbol: '﷼', label: 'Riyal' },
  { code: 'KWD', symbol: 'KD', label: 'Dinar' },
];

export function currencySymbol(code: string): string {
  return CURRENCY_OPTIONS.find((c) => c.code === code)?.symbol ?? code;
}

/** Groups, Friends and Personal draw every dollar currency as a plain "$". */
export function plainSymbol(code: string): string {
  const symbol = currencySymbol(code);
  return symbol === 'A$' ? '$' : symbol;
}

/** Without a sign. */
export const plainMoney = (minor: number, code: string): string =>
  withSymbol(plainSymbol(code), groupThousands(formatMinorUnits(Math.abs(minor), currencyExponent(code))));

/** Personal amounts. A minus sign means the balance is in your favour, such as an overpaid card. */
export const personalMoney = (minor: number, code: string): string => `${minor < 0 ? '-' : ''}${plainMoney(minor, code)}`;

/** "$ 64.20" style (symbol, space, figure), as drawn in the mockups. `sign` adds + or -. */
export function formatMoney(amountMinor: number, currency: string, sign: 'none' | 'auto' = 'none'): string {
  const figure = groupThousands(formatMinorUnits(Math.abs(amountMinor), currencyExponent(currency)));
  const prefix = sign === 'auto' ? (amountMinor > 0 ? '+' : amountMinor < 0 ? '-' : '') : '';
  return `${prefix}${currencySymbol(currency)} ${figure}`;
}
