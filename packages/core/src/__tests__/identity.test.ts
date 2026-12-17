import { describe, expect, it } from 'vitest';
import {
  LOCAL_PLACEHOLDER_USER_ID as LOCAL,
  outboxIdsToRetryAfterLinking,
  resolveCurrentIdentity,
  resolveIdFields,
  resolveLedgerEntry,
  resolveParticipant,
  type IdentityAlias,
} from '../identity';
import { computeNetBalances, type LedgerEntry } from '../ledger';
import { splitEqual } from '../splits';
import type { OutboxMutation } from '../sync';

const UID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const alias: IdentityAlias = { localId: LOCAL, userId: UID };

const expense = (id: string, payer: string, people: string[], amountMinor: number): LedgerEntry => ({
  id,
  idempotencyKey: `idem-${id}`,
  kind: 'EXPENSE',
  groupId: 'g1',
  createdBy: payer,
  amountMinor,
  currency: 'USD',
  exchangeRateMicros: 1_000_000,
  splitType: 'equal',
  payers: [{ participantId: payer, paidMinor: amountMinor }],
  splits: splitEqual(amountMinor, people),
  description: id,
  version: 1,
  createdAtMs: 1,
});

describe('identity alias', () => {
  it('maps only the exact placeholder id', () => {
    expect(resolveParticipant(LOCAL, alias)).toBe(UID);
    expect(resolveParticipant('local-me-2', alias)).toBe('local-me-2');
    expect(resolveParticipant('friend-1', alias)).toBe('friend-1');
    expect(resolveParticipant(null, alias)).toBeNull();
    expect(resolveParticipant(LOCAL, null)).toBe(LOCAL);
  });

  it('decides whose data the phone shows', () => {
    expect(resolveCurrentIdentity(null, null)).toEqual({ userId: LOCAL, state: 'local', shouldLink: false });
    expect(resolveCurrentIdentity(UID, null)).toEqual({ userId: UID, state: 'linked', shouldLink: true });
    expect(resolveCurrentIdentity(UID, alias)).toEqual({ userId: UID, state: 'linked', shouldLink: false });
    // Signed out after linking: new writes still belong to the linked account.
    expect(resolveCurrentIdentity(null, alias)).toEqual({ userId: UID, state: 'linked', shouldLink: false });
    // Another account never re-points the alias.
    expect(resolveCurrentIdentity(OTHER, alias)).toEqual({ userId: UID, state: 'other-account', shouldLink: false });
  });

  it('gives one person one balance across placeholder and real-id entries', () => {
    const mixed = [
      expense('a', LOCAL, [LOCAL, 'friend-1'], 1000),
      expense('b', UID, [UID, 'friend-1'], 3000),
      expense('c', 'friend-1', ['friend-1', LOCAL], 500),
    ];
    const allUid = [
      expense('a', UID, [UID, 'friend-1'], 1000),
      expense('b', UID, [UID, 'friend-1'], 3000),
      expense('c', 'friend-1', ['friend-1', UID], 500),
    ];
    const resolved = computeNetBalances(mixed.map((e) => resolveLedgerEntry(e, alias)), 'USD');
    expect(resolved).toEqual(computeNetBalances(allUid, 'USD'));
    expect(resolved[LOCAL]).toBeUndefined();
  });

  it('keeps recorded split amounts, including where an odd cent went', () => {
    const old = expense('odd', 'friend-1', ['friend-1', LOCAL], 501);
    const resolved = resolveLedgerEntry(old, alias);
    expect(resolved.splits.map((s) => s.shareMinor)).toEqual(old.splits.map((s) => s.shareMinor));
    expect(resolved.splits.map((s) => s.participantId)).toEqual(
      old.splits.map((s) => (s.participantId === LOCAL ? UID : s.participantId))
    );
  });

  it('resolves id fields and id lists on rows without touching other fields', () => {
    const rules = [{ id: 'r1', createdBy: LOCAL, payerId: LOCAL, participantIds: [LOCAL, 'friend-1'], name: LOCAL }];
    expect(resolveIdFields(rules, ['createdBy', 'payerId', 'participantIds'], alias)).toEqual([
      { id: 'r1', createdBy: UID, payerId: UID, participantIds: [UID, 'friend-1'], name: LOCAL },
    ]);
  });

  it('retries only items rejected for carrying the placeholder id', () => {
    const item = (id: string, status: OutboxMutation['status'], lastError: string | null): OutboxMutation => ({
      id,
      idempotencyKey: id,
      entityType: 'ledger_entry',
      entityId: id,
      expectedVersion: 0,
      payload: {},
      status,
      attempts: 1,
      lastError,
      createdAtMs: 1,
      updatedAtMs: 1,
    });
    const items = [
      item('placeholder', 'FAILED', 'invalid input syntax for type uuid: "local-me"'),
      item('other-uuid', 'FAILED', 'invalid input syntax for type uuid: "abc"'),
      item('pending', 'PENDING', 'invalid input syntax for type uuid: "local-me"'),
      item('no-error', 'FAILED', null),
    ];
    expect(outboxIdsToRetryAfterLinking(items)).toEqual(['placeholder']);
  });
});
