import { describe, expect, it } from 'vitest';
import {
  debtBalance,
  monthlyOutflowMinor,
  spendingReport,
  routeCapture,
  settleFull,
  settlePartial,
  suggestCategory,
  type PersonalEntryInput,
} from '../index';

let n = 0;
const e = (monthKey: string, amountMinor: number, kind: 'expense' | 'income' = 'expense', currency = 'CAD'): PersonalEntryInput => ({
  id: `e${n++}`,
  idempotencyKey: `k${n}`,
  spaceId: 's',
  amountMinor,
  currency,
  category: 'General',
  merchant: 'm',
  monthKey,
  isReimbursable: false,
  reimbursementStatus: 'none',
  isMonthClosing: false,
  createdAtMs: 0,
  kind,
});

describe('debtBalance', () => {
  const entries = [e('2026-01', 10000), e('2026-01', 2500, 'income'), e('2026-02', 4000), e('2026-02', 1000, 'income'), e('2026-02', 999, 'expense', 'USD')];
  it('carries closing balance across months', () => {
    expect(debtBalance(entries, '2026-01', 'CAD')).toMatchObject({ broughtForwardMinor: 0, chargesMinor: 10000, paymentsMinor: 2500, closingMinor: 7500 });
    expect(debtBalance(entries, '2026-02', 'CAD')).toMatchObject({ broughtForwardMinor: 7500, chargesMinor: 4000, paymentsMinor: 1000, closingMinor: 10500 });
    expect(debtBalance(entries, '2026-03', 'CAD')).toMatchObject({ broughtForwardMinor: 10500, closingMinor: 10500 });
  });
});

describe('settlement', () => {
  const bal = debtBalance([e('2026-01', 5000)], '2026-01', 'CAD');
  it('full settles the whole balance as a new income record', () => {
    expect(settleFull(bal)).toEqual({ ok: true, payment: { amountMinor: 5000, currency: 'CAD', category: 'Debt payment', kind: 'income', paidFrom: 'Other' } });
  });
  it('partial validates', () => {
    expect(settlePartial(bal, 1200).ok).toBe(true);
    expect(settlePartial(bal, 0).ok).toBe(false);
    expect(settlePartial(bal, -5).ok).toBe(false);
    expect(settlePartial(bal, 12.5).ok).toBe(false);
    expect(settlePartial(bal, 5001).ok).toBe(false);
    expect(settlePartial(bal, 100, 'USD').ok).toBe(false);
  });
  it('nothing owed cannot be settled', () => {
    expect(settleFull(debtBalance([], '2026-01', 'CAD')).ok).toBe(false);
  });
});

describe('paid-from and reports', () => {
  const bal = debtBalance([e('2026-01', 5000)], '2026-01', 'CAD');
  it('records paid-from and rejects unknown methods', () => {
    const r = settlePartial(bal, 1000, 'CAD', 'Debit');
    expect(r.ok && r.payment.paidFrom).toBe('Debit');
    expect(settleFull(bal, 'Cash').ok).toBe(true);
    expect(settlePartial(bal, 1000, 'CAD', 'Bitcoin' as never).ok).toBe(false);
  });
  const ents = [
    { ...e('2026-02', 1000), category: 'Groceries', merchant: 'A' },
    { ...e('2026-02', 500), category: 'Groceries', merchant: 'A' },
    { ...e('2026-02', 500), category: 'Dining', merchant: 'B' },
    { ...e('2026-02', 9999, 'income'), category: 'Salary' },
    { ...e('2026-01', 700), category: 'Dining' },
  ];
  it('outflow ignores income, other months and currencies', () => {
    expect(monthlyOutflowMinor(ents, '2026-02', 'CAD')).toBe(2000);
    expect(monthlyOutflowMinor(ents, '2026-02', 'USD')).toBe(0);
  });
  it('spending report groups and sums to 100', () => {
    const r = spendingReport(ents, '2026-02', 'CAD');
    expect(r.totalMinor).toBe(2000);
    expect(r.categories.map((c) => [c.category, c.count, c.percent])).toEqual([['Groceries', 2, 75], ['Dining', 1, 25]]);
    expect(r.largestCategory).toBe('Groceries');
    expect(r.avgPerCategoryMinor).toBe(1000);
    expect(r.topMerchants[0]).toEqual({ merchant: 'A', amountMinor: 1500 });
  });
});

describe('suggestCategory', () => {
  it.each([
    ['Walmart', 'Groceries'], ['COSTCO WHOLESALE #12', 'Groceries'], ['Starbucks', 'Dining'], ['Uber trip', 'Transport'],
    ['Shell', 'Transport'], ['Netflix', 'Subscriptions'], ['Hydro One', 'Utilities'], ['Shoppers Drug Mart', 'Health'],
    ['Amazon.ca', 'Shopping'], ['Cineplex', 'Entertainment'], ['Landlord May', 'Rent'], ['Zzz unknown', 'General'], ['', 'General'],
  ])('%s -> %s', (m, c) => expect(suggestCategory(m)).toBe(c));
});

describe('routeCapture', () => {
  const cap = { id: 'c1', amountMinor: 1850, currency: 'cad', merchant: 'Walmart', createdAtMs: Date.UTC(2026, 4, 3), profileId: null };
  it('builds a personal entry for the chosen space, idempotently', () => {
    const a = routeCapture(cap, 'space-1');
    expect(a).toMatchObject({ spaceId: 'space-1', amountMinor: 1850, currency: 'CAD', category: 'Groceries', monthKey: '2026-05', kind: 'expense' });
    expect(routeCapture(cap, 'space-1').idempotencyKey).toBe(a.idempotencyKey);
  });
});
