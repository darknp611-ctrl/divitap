import type { PersonalEntryInput } from './personal';
import { isIncomeEntry } from './personal';

/** A space is a profile. A debt profile tracks what the user owes: expenses are charges, income entries are payments. */
export type SpaceKind = 'standard' | 'debt';

export const DEBT_PAYMENT_CATEGORY = 'Debt payment';

export interface DebtBalance {
  readonly currency: string;
  readonly broughtForwardMinor: number;
  readonly chargesMinor: number;
  readonly paymentsMinor: number;
  readonly closingMinor: number;
}

/** Month balance. Brought forward = closing balance of every earlier month, so debt carries across months. */
export function debtBalance(
  entries: readonly PersonalEntryInput[],
  monthKey: string,
  currency: string
): DebtBalance {
  const cur = currency.trim().toUpperCase();
  let broughtForwardMinor = 0;
  let chargesMinor = 0;
  let paymentsMinor = 0;
  for (const e of entries) {
    if (e.isMonthClosing || e.currency.trim().toUpperCase() !== cur) continue;
    const signed = isIncomeEntry(e) ? -e.amountMinor : e.amountMinor;
    if (e.monthKey < monthKey) broughtForwardMinor += signed;
    else if (e.monthKey === monthKey) {
      if (signed < 0) paymentsMinor += e.amountMinor;
      else chargesMinor += e.amountMinor;
    }
  }
  return {
    currency: cur,
    broughtForwardMinor,
    chargesMinor,
    paymentsMinor,
    closingMinor: broughtForwardMinor + chargesMinor - paymentsMinor,
  };
}

export interface DebtPaymentInput {
  readonly amountMinor: number;
  readonly currency: string;
  readonly category: typeof DEBT_PAYMENT_CATEGORY;
  readonly kind: 'income';
}

export type SettleResult =
  | { readonly ok: true; readonly payment: DebtPaymentInput }
  | { readonly ok: false; readonly error: string };

/** Validates and builds a NEW payment record; history is never edited. */
export function settlePartial(
  balance: DebtBalance,
  amountMinor: number,
  currency: string = balance.currency
): SettleResult {
  if (currency.trim().toUpperCase() !== balance.currency) {
    return { ok: false, error: 'Currency does not match this profile.' };
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    return { ok: false, error: 'Enter a positive amount.' };
  }
  if (amountMinor > balance.closingMinor) {
    return { ok: false, error: 'Amount is more than you owe.' };
  }
  return {
    ok: true,
    payment: { amountMinor, currency: balance.currency, category: DEBT_PAYMENT_CATEGORY, kind: 'income' },
  };
}

export function settleFull(balance: DebtBalance): SettleResult {
  return settlePartial(balance, balance.closingMinor);
}
