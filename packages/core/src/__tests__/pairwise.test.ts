import { describe, expect, it } from 'vitest';
import { computePairwiseLedger, type LedgerEntry } from '../index';

const base = {
  idempotencyKey: 'k',
  createdBy: 'me',
  currency: 'CAD',
  exchangeRateMicros: 1_000_000,
  splitType: 'equal' as const,
  version: 1,
};
const expense = (id: string, o: Partial<LedgerEntry>): LedgerEntry =>
  ({ ...base, id, kind: 'EXPENSE', description: id, amountMinor: 0, payers: [], splits: [], createdAtMs: 1, ...o }) as LedgerEntry;

const ME = new Set(['me']);
// The same friend: a 1:1 friend id and a group member id.
const DEEP = new Set(['friend-deep', 'member-deep']);

describe('computePairwiseLedger', () => {
  it('adds direct and group expenses between two people, and ignores others', () => {
    const entries: LedgerEntry[] = [
      // Direct: I paid 30, split equally -> Deep owes me 15.
      expense('lunch', {
        friendLinkId: 'friend-deep',
        amountMinor: 3000,
        payers: [{ participantId: 'me', paidMinor: 3000 }],
        splits: [{ participantId: 'me', shareMinor: 1500 }, { participantId: 'friend-deep', shareMinor: 1500 }],
        createdAtMs: 2,
      }),
      // Group of 3: Deep paid 90 -> I owe Deep my 30.
      expense('rent', {
        groupId: 'home',
        amountMinor: 9000,
        payers: [{ participantId: 'member-deep', paidMinor: 9000 }],
        splits: [
          { participantId: 'me', shareMinor: 3000 },
          { participantId: 'member-deep', shareMinor: 3000 },
          { participantId: 'member-sam', shareMinor: 3000 },
        ],
        createdAtMs: 3,
      }),
      // Sam paid, Deep is not in it: nothing between me and Deep.
      expense('taxi', {
        groupId: 'home',
        amountMinor: 2000,
        payers: [{ participantId: 'member-sam', paidMinor: 2000 }],
        splits: [{ participantId: 'me', shareMinor: 1000 }, { participantId: 'member-sam', shareMinor: 1000 }],
      }),
    ];
    const { items, netMinor } = computePairwiseLedger(entries, ME, DEEP, 'CAD');
    expect(items.map((i) => [i.rootId, i.deltaMinor])).toEqual([
      ['rent', -3000],
      ['lunch', 1500],
    ]);
    expect(items[0]).toMatchObject({ groupId: 'home', myShareMinor: 3000, theirShareMinor: 3000 });
    expect(netMinor).toBe(-1500);
  });

  it('drops deleted expenses and applies settlements', () => {
    const entries: LedgerEntry[] = [
      expense('dinner', {
        amountMinor: 2000,
        payers: [{ participantId: 'me', paidMinor: 2000 }],
        splits: [{ participantId: 'me', shareMinor: 1000 }, { participantId: 'friend-deep', shareMinor: 1000 }],
      }),
      expense('old', {
        amountMinor: 5000,
        payers: [{ participantId: 'me', paidMinor: 5000 }],
        splits: [{ participantId: 'friend-deep', shareMinor: 5000 }],
      }),
      { ...expense('del', {}), kind: 'DELETE', targetEntryId: 'old', createdAtMs: 5 },
      // Deep pays me back 4.00.
      { ...expense('pay', {}), kind: 'SETTLEMENT', amountMinor: 400, payers: [{ participantId: 'friend-deep', paidMinor: 400 }], splits: [{ participantId: 'me', shareMinor: 400 }], createdAtMs: 6 },
    ];
    const { items, netMinor } = computePairwiseLedger(entries, ME, DEEP, 'CAD');
    expect(items.map((i) => i.rootId)).toEqual(['pay', 'dinner']);
    expect(netMinor).toBe(600);
  });
});
