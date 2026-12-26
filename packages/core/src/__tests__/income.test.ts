import { describe, expect, it } from 'vitest';
import {
  computeBudgetProgress,
  computeCategoryBreakdown,
  computeMonthCashflow,
  computeMonthlySpendSeries,
  type PersonalEntryInput,
} from '../index';

const base = {
  spaceId: 's1',
  currency: 'CAD',
  monthKey: '2026-10',
  isReimbursable: false,
  reimbursementStatus: 'none' as const,
  isMonthClosing: false,
  createdAtMs: 1,
};
let n = 0;
const e = (over: Partial<PersonalEntryInput>): PersonalEntryInput => ({
  ...base,
  id: `e${++n}`,
  idempotencyKey: `k${n}`,
  amountMinor: 1000,
  category: 'Food',
  merchant: 'Shop',
  ...over,
});

describe('personal income', () => {
  const entries = [
    e({ amountMinor: 500000, kind: 'income', category: 'Salary', merchant: 'Employer' }),
    e({ amountMinor: 12000 }),
    e({ amountMinor: 8000, category: 'Transport' }),
    e({ amountMinor: 9999, monthKey: '2026-09', kind: 'income' }),
  ];

  it('computes cashflow with integer math', () => {
    expect(computeMonthCashflow(entries, '2026-10', 's1', 'cad')).toEqual({
      monthKey: '2026-10',
      currency: 'CAD',
      incomeMinor: 500000,
      expenseMinor: 20000,
      netMinor: 480000,
      savingsRatePercent: 96,
    });
  });

  it('has a zero savings rate and negative net when there is no income', () => {
    const c = computeMonthCashflow([e({ amountMinor: 700 })], '2026-10', 's1', 'CAD');
    expect(c.savingsRatePercent).toBe(0);
    expect(c.netMinor).toBe(-700);
  });

  it('never counts income as spend in budgets, categories or the monthly series', () => {
    const b = computeBudgetProgress(
      [{ id: 'b', spaceId: 's1', category: 'ALL', limitMinor: 50000, currency: 'CAD' }],
      entries,
      '2026-10',
      's1',
      'CAD'
    );
    expect(b[0].spentMinor).toBe(20000);
    const cats = computeCategoryBreakdown(entries, [], 'u', '2026-10', 'CAD');
    expect(cats.map((c) => c.category).sort()).toEqual(['Food', 'Transport']);
    const series = computeMonthlySpendSeries(entries, [], 'u', ['2026-09', '2026-10'], 'CAD');
    expect(series[0].personalMinor).toBe(0);
    expect(series[1].personalMinor).toBe(20000);
  });

  it('treats entries without a kind as expenses', () => {
    expect(computeMonthCashflow([e({ amountMinor: 300 })], '2026-10', 's1', 'CAD').expenseMinor).toBe(300);
  });
});
