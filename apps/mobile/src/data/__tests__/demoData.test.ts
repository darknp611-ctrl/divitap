import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersonalEntryRecord } from '../local/types';

const added: PersonalEntryRecord[] = [];
const budgets: Array<{ id?: string; category: string }> = [];
vi.mock('../local/personal', () => ({
  appendLocalPersonalEntry: async (e: PersonalEntryRecord) => {
    added.push(e);
  },
}));
vi.mock('../local/planning', () => ({
  upsertLocalBudget: async (b: { id?: string; category: string }) => {
    budgets.push(b);
  },
}));

import { computeMonthCashflow } from '@divitap/core';
import { buildMonthRows, lastMonths, seedDemoPersonalData } from '../local/demoData';

describe('demo personal data', () => {
  beforeEach(() => {
    added.length = 0;
    budgets.length = 0;
  });

  it('lists three months ending with the current one', () => {
    expect(lastMonths(new Date(Date.UTC(2026, 11, 18)), 3)).toEqual([
      [2026, 10],
      [2026, 11],
      [2026, 12],
    ]);
    expect(lastMonths(new Date(Date.UTC(2026, 0, 5)), 3)).toEqual([
      [2025, 11],
      [2025, 12],
      [2026, 1],
    ]);
  });

  it('writes unique keys, integer amounts and only past days in the current month', async () => {
    const count = await seedDemoPersonalData('space-1', 'CAD', new Date(Date.UTC(2026, 11, 18)));
    expect(count).toBe(added.length);
    expect(new Set(added.map((e) => e.idempotencyKey)).size).toBe(added.length);
    expect(added.every((e) => Number.isInteger(e.amountMinor) && e.amountMinor > 0)).toBe(true);
    const december = added.filter((e) => e.monthKey === '2026-12');
    expect(december.every((e) => new Date(e.createdAtMs).getUTCDate() <= 18)).toBe(true);
    expect(added.filter((e) => e.monthKey === '2026-10').length).toBe(buildMonthRows(0).length);
  });

  it('gives every month income, spending and a positive net so the screen shows a realistic person', async () => {
    await seedDemoPersonalData('space-1', 'CAD', new Date(Date.UTC(2026, 11, 28)));
    for (const key of ['2026-10', '2026-11', '2026-12']) {
      const c = computeMonthCashflow(added, key, 'space-1', 'CAD');
      expect(c.incomeMinor).toBeGreaterThan(0);
      expect(c.expenseMinor).toBeGreaterThan(0);
      expect(c.netMinor).toBeGreaterThan(0);
    }
  });

  it('uses fixed budget ids so loading twice does not duplicate budgets', async () => {
    await seedDemoPersonalData('space-1', 'CAD');
    expect(budgets.every((b) => typeof b.id === 'string' && b.id.startsWith('demo-budget-'))).toBe(true);
  });
});
