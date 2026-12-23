import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  splitAdjustment,
  splitEqual,
  splitExact,
  splitItemized,
  splitPercent,
  splitShares,
} from '../splits';
import {
  computeNetBalances,
  createRefundReversalEntry,
  simplifyDebts,
  type LedgerEntry,
} from '../ledger';

const participantIdsArb = fc
  .uniqueArray(fc.stringMatching(/^[a-z]{3,8}$/), { minLength: 1, maxLength: 8 });

describe('split engine properties', () => {
  it('equal splits always sum strictly to totalMinor and assign leftover cents deterministically', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        participantIdsArb,
        (total, ids) => {
          const a = splitEqual(total, ids);
          const b = splitEqual(total, [...ids].reverse());
          expect(a).toEqual(b);
          expect(a.reduce((acc, s) => acc + s.shareMinor, 0)).toBe(total);
          const minShare = Math.min(...a.map((s) => s.shareMinor));
          const maxShare = Math.max(...a.map((s) => s.shareMinor));
          expect(maxShare - minShare).toBeLessThanOrEqual(1);
        }
      )
    );
  });

  it('shares and percent splits always sum strictly to totalMinor', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500_000 }),
        fc.uniqueArray(fc.stringMatching(/^u\d{1,3}$/), { minLength: 2, maxLength: 6 }),
        fc.array(fc.integer({ min: 1, max: 20 }), { minLength: 6, maxLength: 6 }),
        (total, ids, rawWeights) => {
          const allocs = ids.map((id, i) => ({ participantId: id, weight: rawWeights[i] }));
          const byShares = splitShares(total, allocs);
          expect(byShares.reduce((acc, s) => acc + s.shareMinor, 0)).toBe(total);

          const totalW = allocs.reduce((acc, a) => acc + a.weight, 0);
          let remBps = 10_000;
          const pctAllocs = allocs.map((a, idx) => {
            if (idx === allocs.length - 1) {
              return { participantId: a.participantId, basisPoints: remBps };
            }
            const bps = Math.floor((a.weight * 10_000) / totalW);
            remBps -= bps;
            return { participantId: a.participantId, basisPoints: bps };
          });
          const byPct = splitPercent(total, pctAllocs);
          expect(byPct.reduce((acc, s) => acc + s.shareMinor, 0)).toBe(total);
        }
      )
    );
  });

  it('supports exact, adjustment, and manual itemized splits summing exactly to total', () => {
    const exact = splitExact(1000, [
      { participantId: 'b', amountMinor: 600 },
      { participantId: 'a', amountMinor: 400 },
    ]);
    expect(exact).toEqual([
      { participantId: 'a', shareMinor: 400 },
      { participantId: 'b', shareMinor: 600 },
    ]);

    const adjusted = splitAdjustment(1000, [
      { participantId: 'a', adjustmentMinor: 200 },
      { participantId: 'b', adjustmentMinor: 0 },
    ]);
    expect(adjusted).toEqual([
      { participantId: 'a', shareMinor: 600 },
      { participantId: 'b', shareMinor: 400 },
    ]);
  });
});

describe('itemized split: own amounts first, the rest shared equally', () => {
  const shares = (total: number, items: Record<string, number>, ids = ['a', 'b', 'c']) =>
    splitItemized(total, ids, items).map((x) => x.shareMinor);

  it('gives one person their item plus an equal part of what is left', () => {
    // 100.00 with 12.34 for a: 87.66 left, 29.22 each
    expect(shares(10000, { a: 1234 })).toEqual([4156, 2922, 2922]);
  });
  it('takes the items of several people off the total first', () => {
    // 100.00 - 12.34 - 20.00 = 67.66: 22.56 / 22.55 / 22.55
    expect(shares(10000, { a: 1234, b: 2000 })).toEqual([3490, 4255, 2255]);
  });
  it('gives leftover cents out the same way every time, whatever the order', () => {
    const one = splitItemized(1000, ['a', 'b', 'c'], { b: 1 });
    const two = splitItemized(1000, ['c', 'b', 'a'], { b: 1 });
    expect(one).toEqual(two);
    expect(one.reduce((n, x) => n + x.shareMinor, 0)).toBe(1000);
  });
  it('works with no items, and with items that use up the whole total', () => {
    expect(shares(900, {})).toEqual([300, 300, 300]);
    expect(shares(900, { a: 400, b: 500 })).toEqual([400, 500, 0]);
  });
  it('refuses items above the total, negative items and people who are not in the split', () => {
    expect(() => shares(1000, { a: 600, b: 401 })).toThrow('exceed');
    expect(() => shares(1000, { a: -1 })).toThrow(RangeError);
    expect(() => shares(1000, { z: 100 })).toThrow('z');
  });
  it('always adds up to the exact total, and nobody pays less than their item', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 50_000 }), { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 0, max: 500_000 }),
        (amounts, rest) => {
          const ids = amounts.map((_, i) => `p${i}`);
          const items = Object.fromEntries(ids.map((id, i) => [id, amounts[i]]));
          const total = amounts.reduce((a, b) => a + b, 0) + rest;
          const out = splitItemized(total, ids, items);
          expect(out.reduce((n, x) => n + x.shareMinor, 0)).toBe(total);
          const extras = out.map((x) => x.shareMinor - items[x.participantId]);
          expect(Math.min(...extras)).toBeGreaterThanOrEqual(0);
          expect(Math.max(...extras) - Math.min(...extras)).toBeLessThanOrEqual(1);
        }
      )
    );
  });
});

describe('balance, simplified debts, and refund invariants', () => {
  it('simplified debts preserve every person net balance and settle everything to zero', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            payerIdx: fc.integer({ min: 0, max: 3 }),
            amount: fc.integer({ min: 1, max: 20_000 }),
          }),
          { minLength: 1, maxLength: 10 }
        ),
        (txs) => {
          const users = ['alice', 'bob', 'carol', 'dave'];
          const entries: LedgerEntry[] = txs.map((tx, idx) => ({
            id: `exp-${idx}`,
            idempotencyKey: `idem-${idx}`,
            kind: 'EXPENSE',
            createdBy: users[tx.payerIdx],
            amountMinor: tx.amount,
            currency: 'USD',
            exchangeRateMicros: 1_000_000,
            splitType: 'equal',
            payers: [{ participantId: users[tx.payerIdx], paidMinor: tx.amount }],
            splits: splitEqual(tx.amount, users),
            description: `Expense ${idx}`,
            version: 1,
            createdAtMs: 1_765_000_000_000 + idx * 1000,
          }));

          const net = computeNetBalances(entries, 'USD');
          const transfers = simplifyDebts(net);

          // Apply simplified transfers and confirm everyone's net balance becomes 0
          const after: Record<string, number> = { ...net };
          for (const t of transfers) {
            after[t.from] = (after[t.from] ?? 0) + t.amountMinor;
            after[t.to] = (after[t.to] ?? 0) - t.amountMinor;
          }
          for (const val of Object.values(after)) {
            expect(val).toBe(0);
          }
        }
      )
    );
  });

  it('append-only edit, delete, settlement, and refund reversal preserve net balances', () => {
    const exp1: LedgerEntry = {
      id: 'e1',
      idempotencyKey: 'k1',
      kind: 'EXPENSE',
      groupId: 'g1',
      createdBy: 'alice',
      amountMinor: 2000,
      currency: 'USD',
      exchangeRateMicros: 1_000_000,
      splitType: 'equal',
      payers: [{ participantId: 'alice', paidMinor: 2000 }],
      splits: splitEqual(2000, ['alice', 'bob']),
      description: 'Lunch',
      version: 1,
      createdAtMs: 1000,
    };
    const edit1: LedgerEntry = {
      ...exp1,
      id: 'e1-edit',
      idempotencyKey: 'k2',
      kind: 'EDIT',
      targetEntryId: 'e1',
      amountMinor: 3000,
      payers: [{ participantId: 'alice', paidMinor: 3000 }],
      splits: splitEqual(3000, ['alice', 'bob']),
      version: 2,
      createdAtMs: 2000,
    };
    const settlePartial: LedgerEntry = {
      id: 's1',
      idempotencyKey: 'k3',
      kind: 'SETTLEMENT',
      groupId: 'g1',
      createdBy: 'bob',
      amountMinor: 500,
      currency: 'USD',
      exchangeRateMicros: 1_000_000,
      payers: [{ participantId: 'bob', paidMinor: 500 }],
      splits: [{ participantId: 'alice', shareMinor: 500 }],
      description: 'Partial settle',
      version: 1,
      createdAtMs: 3000,
    };

    expect(computeNetBalances([exp1, edit1, settlePartial], 'USD')).toEqual({
      alice: 1000,
      bob: -1000,
    });

    // Refund reversal cancels an expense cleanly
    const refund = createRefundReversalEntry(exp1, 'r1', 'k4', 4000);
    expect(computeNetBalances([exp1, refund], 'USD')).toEqual({});

    // Append-only delete voids target expense without erasing history
    const del1: LedgerEntry = {
      ...exp1,
      id: 'd1',
      idempotencyKey: 'k5',
      kind: 'DELETE',
      targetEntryId: 'e1',
      version: 3,
      createdAtMs: 5000,
    };
    expect(computeNetBalances([exp1, edit1, del1], 'USD')).toEqual({});
  });
});
