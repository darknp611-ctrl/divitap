import { describe, expect, it } from 'vitest';
import { entryForStore, entryForView, friendCode, otherAccount } from '../friendLinks';
import type { LedgerEntry } from '../ledger';

const A = 'account-a';
const B = 'account-b';
const link = { id: 'link', ownerUserId: A, friendUserId: B };
const entry = (createdBy: string, payer: string, sharer: string): LedgerEntry => ({
  id: 'e', idempotencyKey: 'e', kind: 'EXPENSE', friendLinkId: 'link', createdBy, amountMinor: 100, currency: 'CAD',
  exchangeRateMicros: 1_000_000, splitType: 'exact', payers: [{ participantId: payer, paidMinor: 100 }],
  splits: [{ participantId: sharer, shareMinor: 100 }], description: 'Lunch', version: 1, createdAtMs: 1,
});
const people = (e: LedgerEntry) => [e.payers[0].participantId, e.splits[0].participantId];

describe('linked friends', () => {
  it('shows an entry from before the link to each side with themselves in it', () => {
    const old = entry(A, A, 'link');
    expect(people(entryForView(old, link, A))).toEqual([A, 'link']);
    expect(people(entryForView(old, link, B))).toEqual(['link', B]);
  });

  it('stores what either side writes under the two accounts, and the other side reads it the right way round', () => {
    const byA = entryForStore(entry(A, A, 'link'), link);
    expect(people(byA)).toEqual([A, B]);
    expect(people(entryForView(byA, link, B))).toEqual(['link', B]);
    const byB = entryForStore(entry(B, B, 'link'), link);
    expect(people(byB)).toEqual([B, A]);
    expect(people(entryForView(byB, link, A))).toEqual(['link', A]);
    expect(people(entryForView(byB, link, B))).toEqual([B, 'link']);
  });

  it('leaves entries of a friend without an account alone', () => {
    const placeholder = { ...link, friendUserId: null };
    const e = entry(A, A, 'link');
    expect(entryForStore(e, placeholder)).toBe(e);
    expect(entryForView(e, placeholder, A)).toBe(e);
    expect(otherAccount(placeholder, A)).toBeNull();
  });

  it('tells a friend code from a group code', () => {
    expect(friendCode('F-0123ABCDEFGHJKMN')).toBe('0123ABCDEFGHJKMN');
    expect(friendCode(' f 0123-abcd-efgh-jkmn ')).toBe('0123ABCDEFGHJKMN');
    expect(friendCode('0123ABCDEFGHJKMN')).toBeNull();
    expect(friendCode('F123ABCDEFGHJKMN')).toBeNull();
  });
});
