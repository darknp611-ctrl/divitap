import { currencyExponent, formatMinorUnits, groupThousands } from '@divitap/core';

export function money(minor: number, currency: string): string {
  return `${currency} ${groupThousands(formatMinorUnits(Math.abs(minor), currencyExponent(currency)))}`;
}
