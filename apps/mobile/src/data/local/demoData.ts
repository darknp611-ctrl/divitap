import type { BudgetRule } from '@divitap/core';
import { appendLocalPersonalEntry } from './personal';
import { upsertLocalBudget } from './planning';
import type { PersonalEntryRecord } from './types';

/** Idempotency-key prefix, so demo rows are recognisable and loading twice adds nothing. */
export const DEMO_PREFIX = 'demo-';

interface Row {
  readonly day: number;
  readonly merchant: string;
  readonly category: string;
  readonly amountMinor: number;
  readonly kind?: 'income';
  readonly reimbursable?: boolean;
}

/** Calendar months back from `now`, oldest first, as [year, month(1-12)]. */
export function lastMonths(now: Date, count: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push([d.getUTCFullYear(), d.getUTCMonth() + 1]);
  }
  return out;
}

/** One month of a believable single-person budget. `variant` nudges amounts so months differ. */
export function buildMonthRows(variant: number): Row[] {
  const v = (base: number, step: number) => base + variant * step;
  return [
    { day: 1, merchant: 'Northline Payroll', category: 'Salary', amountMinor: 235000, kind: 'income' },
    { day: 15, merchant: 'Northline Payroll', category: 'Salary', amountMinor: 235000, kind: 'income' },
    { day: 22, merchant: 'Freelance: Brightside Studio', category: 'Freelance', amountMinor: v(42000, 9500), kind: 'income' },
    { day: 1, merchant: 'Maple Court Rent', category: 'Rent', amountMinor: 148000 },
    { day: 3, merchant: 'Hydro One', category: 'Utilities', amountMinor: v(9400, 1250) },
    { day: 3, merchant: 'Fibre Internet', category: 'Utilities', amountMinor: 7500 },
    { day: 4, merchant: 'Netflix', category: 'Subscriptions', amountMinor: 1699 },
    { day: 4, merchant: 'Spotify', category: 'Subscriptions', amountMinor: 1199 },
    { day: 5, merchant: 'Iron Works Gym', category: 'Health', amountMinor: 4500 },
    { day: 2, merchant: 'Freshco Market', category: 'Groceries', amountMinor: v(11850, 640) },
    { day: 8, merchant: 'Freshco Market', category: 'Groceries', amountMinor: v(8720, 410) },
    { day: 14, merchant: 'Green Basket', category: 'Groceries', amountMinor: v(10230, 300) },
    { day: 21, merchant: 'Freshco Market', category: 'Groceries', amountMinor: v(9140, 520) },
    { day: 27, merchant: 'Green Basket', category: 'Groceries', amountMinor: v(7480, 380) },
    { day: 6, merchant: 'Ember Coffee', category: 'Dining', amountMinor: 895 },
    { day: 9, merchant: 'Ember Coffee', category: 'Dining', amountMinor: 1040 },
    { day: 12, merchant: 'Sakura Sushi', category: 'Dining', amountMinor: v(5620, 900) },
    { day: 18, merchant: 'Ember Coffee', category: 'Dining', amountMinor: 950 },
    { day: 24, merchant: 'Harbour Grill', category: 'Dining', amountMinor: v(7480, 1200) },
    { day: 7, merchant: 'Metro Transit Pass', category: 'Transport', amountMinor: 15600 },
    { day: 13, merchant: 'Uber', category: 'Transport', amountMinor: v(2260, 300) },
    { day: 25, merchant: 'Uber', category: 'Transport', amountMinor: v(1840, 250) },
    { day: 16, merchant: 'Pine & Co Clothing', category: 'Shopping', amountMinor: v(6400, 3800) },
    { day: 19, merchant: 'Paperback Books', category: 'Shopping', amountMinor: 2350 },
    { day: 11, merchant: 'Cinema Royale', category: 'Entertainment', amountMinor: 3200 },
    { day: 28, merchant: 'Pharmacy Plus', category: 'Health', amountMinor: v(1890, 410) },
    { day: 10, merchant: 'Conference Travel (work)', category: 'Work', amountMinor: v(18500, 6000), reimbursable: true },
  ];
}

export const DEMO_BUDGETS: ReadonlyArray<{ category: string; limitMinor: number }> = [
  { category: 'ALL', limitMinor: 360000 },
  { category: 'Groceries', limitMinor: 50000 },
  { category: 'Dining', limitMinor: 20000 },
  { category: 'Transport', limitMinor: 22000 },
  { category: 'Shopping', limitMinor: 15000 },
];

/**
 * Loads three months of one person's income and spending into a personal space.
 * Safe to run twice: every row has a fixed idempotency key. Debug/demo use only.
 */
export async function seedDemoPersonalData(
  spaceId: string,
  currency: string,
  now: Date = new Date()
): Promise<number> {
  let added = 0;
  const months = lastMonths(now, 3);
  for (let m = 0; m < months.length; m += 1) {
    const [year, month] = months[m];
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const rows = buildMonthRows(m);
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      // Current month: only days that have already happened.
      if (m === months.length - 1 && r.day > now.getUTCDate()) continue;
      const entry: PersonalEntryRecord = {
        id: `${DEMO_PREFIX}${monthKey}-${i}`,
        idempotencyKey: `${DEMO_PREFIX}${monthKey}-${i}`,
        spaceId,
        amountMinor: r.amountMinor,
        currency,
        category: r.category,
        merchant: r.merchant,
        monthKey,
        isReimbursable: r.reimbursable === true,
        reimbursementStatus: r.reimbursable ? (m === 0 ? 'reimbursed' : 'awaiting_payment') : 'none',
        isMonthClosing: false,
        createdAtMs: Date.UTC(year, month - 1, r.day, 12, 0, 0),
        kind: r.kind === 'income' ? 'income' : 'expense',
      };
      await appendLocalPersonalEntry(entry);
      added += 1;
    }
  }
  for (const b of DEMO_BUDGETS) {
    const rule: Omit<BudgetRule, 'id'> & { id: string } = { id: `${DEMO_PREFIX}budget-${spaceId}-${b.category}`, spaceId, category: b.category, limitMinor: b.limitMinor, currency };
    await upsertLocalBudget(rule);
  }
  return added;
}
