import type { LedgerEntry } from './ledger';
import { resolveEffectiveExpenses } from './ledger';

export type ReimbursementStatus = 'none' | 'awaiting_payment' | 'reimbursed';

/** Entry direction. Missing means expense, so records written before income existed keep working. */
export type PersonalEntryKind = 'expense' | 'income';

export function isIncomeEntry(e: { readonly kind?: PersonalEntryKind }): boolean {
  return e.kind === 'income';
}

export interface PersonalEntryInput {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly spaceId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly category: string;
  readonly merchant: string;
  readonly monthKey: string;
  readonly isReimbursable: boolean;
  readonly reimbursementStatus: ReimbursementStatus;
  readonly isMonthClosing: boolean;
  readonly createdAtMs: number;
  readonly kind?: PersonalEntryKind;
  /** How a debt payment was paid (Cash, Debit, ...). Set only on debt payments. */
  readonly paidFrom?: string;
}

export interface BudgetRule {
  readonly id: string;
  readonly spaceId: string;
  readonly category: string;
  readonly limitMinor: number;
  readonly currency: string;
  readonly monthKey?: string | null;
}

export interface BudgetProgress {
  readonly budgetId: string;
  readonly category: string;
  readonly limitMinor: number;
  readonly spentMinor: number;
  readonly remainingMinor: number;
  readonly percentUsed: number;
  readonly isOverBudget: boolean;
  readonly currency: string;
}

export interface MonthCloseSummary {
  readonly monthKey: string;
  readonly nextMonthKey: string;
  readonly currency: string;
  readonly personalSpendMinor: number;
  readonly sharedShareMinor: number;
  readonly combinedTotalMinor: number;
  readonly reimbursableAwaitingMinor: number;
  readonly reimbursedMinor: number;
  readonly carryForwardItems: readonly PersonalEntryInput[];
}

export function incrementMonthKey(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!match) {
    throw new RangeError(`Invalid monthKey "${monthKey}"; expected YYYY-MM`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new RangeError(`Invalid month number in "${monthKey}"`);
  }
  if (month === 12) {
    return `${year + 1}-01`;
  }
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

export function computeSharedShareMinorForMonth(
  entries: readonly LedgerEntry[],
  userId: string,
  monthKey: string,
  currency: string
): number {
  const normalizedCurrency = currency.trim().toUpperCase();
  let total = 0;
  for (const resolved of resolveEffectiveExpenses(entries)) {
    if (resolved.isDeleted) continue;
    const e = resolved.effectiveEntry;
    if (e.currency.trim().toUpperCase() !== normalizedCurrency) continue;
    const d = new Date(e.createdAtMs);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (key !== monthKey) continue;
    const userSplit = e.splits.find((s) => s.participantId === userId);
    if (userSplit) {
      total += userSplit.shareMinor;
    }
  }
  return total;
}

/**
 * Computes integer-based budget utilization for a personal space and month.
 * A budget with `category === 'ALL'` tracks total monthly spending across all categories.
 */
export function computeBudgetProgress(
  budgets: readonly BudgetRule[],
  entries: readonly PersonalEntryInput[],
  monthKey: string,
  spaceId: string,
  currency: string
): BudgetProgress[] {
  const normalizedCurrency = currency.trim().toUpperCase();
  const monthEntries = entries.filter(
    (e) =>
      e.spaceId === spaceId &&
      e.monthKey === monthKey &&
      !e.isMonthClosing &&
      !isIncomeEntry(e) &&
      e.currency.trim().toUpperCase() === normalizedCurrency
  );

  return budgets
    .filter(
      (b) =>
        b.spaceId === spaceId &&
        b.currency.trim().toUpperCase() === normalizedCurrency &&
        (!b.monthKey || b.monthKey === monthKey)
    )
    .map((budget) => {
      const catUpper = budget.category.trim().toUpperCase();
      const spentMinor = monthEntries
        .filter((e) => catUpper === 'ALL' || e.category.trim().toUpperCase() === catUpper)
        .reduce((acc, e) => acc + e.amountMinor, 0);
      const remainingMinor = budget.limitMinor - spentMinor;
      const percentUsed =
        budget.limitMinor > 0 ? Math.floor((spentMinor * 100) / budget.limitMinor) : 0;
      return {
        budgetId: budget.id,
        category: budget.category,
        limitMinor: budget.limitMinor,
        spentMinor,
        remainingMinor,
        percentUsed,
        isOverBudget: spentMinor > budget.limitMinor,
        currency: normalizedCurrency,
      };
    });
}

/**
 * Summarizes a month for closing: retains historical entries untouched and returns only
 * uncleared reimbursable (`awaiting_payment`) items to carry forward to the next month.
 */
export function buildMonthCloseSummary(
  entries: readonly PersonalEntryInput[],
  sharedShareMinor: number,
  monthKey: string,
  spaceId: string,
  spaceCurrency: string
): MonthCloseSummary {
  const normalizedCurrency = spaceCurrency.trim().toUpperCase();
  const monthEntries = entries.filter(
    (e) =>
      e.spaceId === spaceId &&
      e.monthKey === monthKey &&
      !e.isMonthClosing &&
      !isIncomeEntry(e) &&
      e.currency.trim().toUpperCase() === normalizedCurrency
  );

  const personalSpendMinor = monthEntries.reduce((acc, e) => acc + e.amountMinor, 0);
  const carryForwardItems = monthEntries.filter(
    (e) => e.isReimbursable && e.reimbursementStatus === 'awaiting_payment'
  );
  const reimbursableAwaitingMinor = carryForwardItems.reduce((acc, e) => acc + e.amountMinor, 0);
  const reimbursedMinor = monthEntries
    .filter((e) => e.isReimbursable && e.reimbursementStatus === 'reimbursed')
    .reduce((acc, e) => acc + e.amountMinor, 0);

  return {
    monthKey,
    nextMonthKey: incrementMonthKey(monthKey),
    currency: normalizedCurrency,
    personalSpendMinor,
    sharedShareMinor,
    combinedTotalMinor: personalSpendMinor + sharedShareMinor,
    reimbursableAwaitingMinor,
    reimbursedMinor,
    carryForwardItems,
  };
}

export interface MonthCashflow {
  readonly monthKey: string;
  readonly currency: string;
  readonly incomeMinor: number;
  readonly expenseMinor: number;
  readonly netMinor: number;
  /** Whole percent of income kept, 0 when there is no income. Can be negative when spending exceeds income. */
  readonly savingsRatePercent: number;
}

/** Income, personal spend and what is left for one space and month. Integer minor units only. */
export function computeMonthCashflow(
  entries: readonly PersonalEntryInput[],
  monthKey: string,
  spaceId: string,
  currency: string
): MonthCashflow {
  const cur = currency.trim().toUpperCase();
  let incomeMinor = 0;
  let expenseMinor = 0;
  for (const e of entries) {
    if (e.spaceId !== spaceId || e.monthKey !== monthKey || e.isMonthClosing) continue;
    if (e.currency.trim().toUpperCase() !== cur) continue;
    if (isIncomeEntry(e)) incomeMinor += e.amountMinor;
    else expenseMinor += e.amountMinor;
  }
  const netMinor = incomeMinor - expenseMinor;
  const savingsRatePercent = incomeMinor > 0 ? Math.floor((netMinor * 100) / incomeMinor) : 0;
  return { monthKey, currency: cur, incomeMinor, expenseMinor, netMinor, savingsRatePercent };
}
