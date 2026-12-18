import { describe, expect, it } from 'vitest';
import { categoryShares } from '../categoryShares';

describe('categoryShares', () => {
  it('matches the mockup month: 142.00 / 88.50 / 56.89 / 42.30 / 25.00', () => {
    const rows = categoryShares([
      { category: 'Utilities', amountMinor: 14200 },
      { category: 'Food', amountMinor: 8850 },
      { category: 'Transport', amountMinor: 5689 },
      { category: 'General', amountMinor: 4230 },
      { category: 'Work', amountMinor: 2500 },
    ]);
    expect(rows.map((r) => r.percent)).toEqual([40, 25, 16, 12, 7]);
  });
  it('ignores month-closing records and returns [] when empty', () => {
    expect(categoryShares([{ category: 'Month Closing', amountMinor: 999, isMonthClosing: true }])).toEqual([]);
  });
  it('always sums to 100', () => {
    const rows = categoryShares([
      { category: 'A', amountMinor: 1 },
      { category: 'B', amountMinor: 1 },
      { category: 'C', amountMinor: 1 },
    ]);
    expect(rows.reduce((a, r) => a + r.percent, 0)).toBe(100);
  });
});
