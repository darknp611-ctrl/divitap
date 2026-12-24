import { plainMoney } from '../../utils/money';

/** A minus sign means the balance is in your favour, such as an overpaid card. */
export function money(minor: number, currency: string): string {
  return `${minor < 0 ? '-' : ''}${plainMoney(minor, currency)}`;
}
