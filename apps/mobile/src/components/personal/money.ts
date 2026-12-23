import { currencyExponent, formatMinorUnits, groupThousands } from '@divitap/core';

/** A minus sign means the balance is in your favour, such as an overpaid card. */
export function money(minor: number, currency: string): string {
  return `${minor < 0 ? '-' : ''}${currency} ${groupThousands(formatMinorUnits(Math.abs(minor), currencyExponent(currency)))}`;
}
