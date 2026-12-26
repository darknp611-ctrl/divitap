import { describe, expect, it } from 'vitest';
import type { LedgerEntry } from '../ledger';
import { memberSpend, settlementNews, spendMonths, stackMonths, weekdaySpend } from '../groupCharts';

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
const entry = (over: Partial<LedgerEntry>): LedgerEntry => ({
  id: 'e', idempotencyKey: 'e', kind: 'EXPENSE', createdBy: 'me', amountMinor: 1000, currency: 'CAD', exchangeRateMicros: 1_000_000,
  payers: [{ participantId: 'me', paidMinor: 1000 }],
  splits: [{ participantId: 'me', shareMinor: 500 }, { participantId: 'sam', shareMinor: 500 }],
  description: 'x', version: 1, createdAtMs: at(2026, 12, 7), ...over,
});

describe('chart sums', () => {
  it('adds each month up by category and leaves other months out', () => {
    const list = [entry({ category: 'Rent', amountMinor: 700 }), entry({ category: 'Rent', amountMinor: 300 }), entry({ amountMinor: 50 }), entry({ createdAtMs: at(2026, 1, 1) })];
    expect(spendMonths(list, ['2026-11', '2026-12'])).toEqual([
      { monthKey: '2026-11', parts: [] },
      { monthKey: '2026-12', parts: [{ category: 'Rent', amountMinor: 1000 }, { category: 'General', amountMinor: 50 }] },
    ]);
  });

  it('keeps the biggest categories of the whole period in one order and folds the rest into Other', () => {
    const { months, order } = stackMonths(
      [
        { monthKey: '2026-11', parts: [{ category: 'A', amountMinor: 5 }, { category: 'B', amountMinor: 90 }] },
        { monthKey: '2026-12', parts: [{ category: 'A', amountMinor: 100 }, { category: 'C', amountMinor: 3 }, { category: 'D', amountMinor: 4 }] },
      ],
      2
    );
    expect(order).toEqual(['A', 'B', 'Other']);
    expect(months[0]).toEqual({ monthKey: '2026-11', totalMinor: 95, parts: [{ category: 'A', amountMinor: 5 }, { category: 'B', amountMinor: 90 }] });
    expect(months[1]).toEqual({ monthKey: '2026-12', totalMinor: 107, parts: [{ category: 'A', amountMinor: 100 }, { category: 'Other', amountMinor: 7 }] });
  });

  it('says what each person paid and what they used, biggest payer first', () => {
    const list = [entry({}), entry({ payers: [{ participantId: 'sam', paidMinor: 3000 }], amountMinor: 3000, splits: [{ participantId: 'me', shareMinor: 3000 }] })];
    expect(memberSpend(list)).toEqual([
      { id: 'sam', paidMinor: 3000, shareMinor: 500 },
      { id: 'me', paidMinor: 1000, shareMinor: 3500 },
    ]);
  });

  it('adds spending up by day of the week, Monday first', () => {
    // 7 December 2026 is a Monday, the 13th a Sunday.
    expect(weekdaySpend([entry({}), entry({ createdAtMs: at(2026, 12, 13), amountMinor: 5 })])).toEqual([1000, 0, 0, 0, 0, 0, 5]);
  });
});

describe('settlement news', () => {
  const now = at(2026, 12, 8);
  const pay = (over: Partial<LedgerEntry>) =>
    entry({ kind: 'SETTLEMENT', createdBy: 'sam', payers: [{ participantId: 'sam', paidMinor: 1000 }], splits: [{ participantId: 'me', shareMinor: 1000 }], ...over });

  it('tells me only about new ones that someone else recorded with me in them', () => {
    const list = [
      pay({ id: 'new' }),
      pay({ id: 'known' }),
      pay({ id: 'mine', createdBy: 'me' }),
      pay({ id: 'others', splits: [{ participantId: 'ana', shareMinor: 1000 }] }),
      pay({ id: 'old', createdAtMs: at(2026, 11, 1) }),
      entry({ id: 'expense', createdBy: 'sam' }),
    ];
    expect(settlementNews(new Set(['known']), list, 'me', now).map((e) => e.id)).toEqual(['new']);
  });

  it('says nothing about one that was removed again', () => {
    expect(settlementNews(new Set(), [pay({ id: 'a' }), entry({ id: 'd', kind: 'DELETE', targetEntryId: 'a' })], 'me', now)).toEqual([]);
  });
});
