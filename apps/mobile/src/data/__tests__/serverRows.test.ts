import { describe, expect, it } from 'vitest';
import { LOCAL_PLACEHOLDER_USER_ID as LOCAL, type OutboxMutation } from '@divitap/core';
import { toServerWrite, type ServerRowContext } from '../serverRows';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const FRIEND_USER = '33333333-3333-4333-8333-333333333333';
const ctx: ServerRowContext = {
  sessionUserId: ME,
  sessionUserName: 'Ana',
  alias: { localId: LOCAL, userId: ME },
  friendUserIdById: new Map([
    ['f-claimed', FRIEND_USER],
    ['f-placeholder', null],
  ]),
};

const item = (entityType: OutboxMutation['entityType'], payload: unknown, entityId = 'x', expectedVersion = 0): OutboxMutation => ({
  id: `o-${entityType}`,
  idempotencyKey: `k-${entityType}`,
  entityType,
  entityId,
  expectedVersion,
  payload,
  status: 'PENDING',
  attempts: 0,
  createdAtMs: 1,
  updatedAtMs: 1,
});

const ledger = (overrides: Record<string, unknown>) =>
  item('ledger_entry', {
    id: 'e1',
    idempotencyKey: 'i1',
    kind: 'EXPENSE',
    groupId: null,
    friendLinkId: 'f-claimed',
    createdBy: LOCAL,
    amountMinor: 1000,
    currency: 'CAD',
    exchangeRateMicros: 1_000_000,
    splitType: 'equal',
    payers: [{ participantId: LOCAL, paidMinor: 1000 }],
    splits: [
      { participantId: LOCAL, shareMinor: 500 },
      { participantId: 'f-claimed', shareMinor: 500 },
    ],
    description: 'Taxi',
    version: 1,
    createdAtMs: 0,
    ...overrides,
  });

describe('server rows for upload', () => {
  it('sends who paid, resolved ids, and the friend as counterparty', () => {
    const write = toServerWrite(ledger({}), ctx);
    expect(write?.kind).toBe('insert');
    const row = write?.kind === 'insert' ? write.row : {};
    expect(row.created_by).toBe(ME);
    expect(row.payers_json).toEqual([{ participantId: ME, paidMinor: 1000 }]);
    expect(row.counterparty_user_id).toBe(FRIEND_USER);
    expect(row.created_at).toBe('1970-01-01T00:00:00.000Z');
  });

  it('leaves the counterparty empty for a friend nobody has claimed', () => {
    const write = toServerWrite(ledger({ friendLinkId: 'f-placeholder' }), ctx);
    expect(write?.kind === 'insert' && write.row.counterparty_user_id).toBeNull();
  });

  it("never uploads another account's rows", () => {
    const otherAccount: ServerRowContext = { ...ctx, sessionUserId: OTHER };
    expect(toServerWrite(ledger({}), otherAccount)).toBeNull();
    expect(toServerWrite(item('group', { id: 'g1', name: 'Flat', createdBy: LOCAL, groupMode: 'standard', tripCurrency: null, archivedAt: null, createdAtMs: 0 }), otherAccount)).toBeNull();
    expect(toServerWrite(item('friend', { id: 'f1', ownerUserId: LOCAL, friendUserId: null, displayName: 'Sam', placeholderEmail: null, claimedAtMs: null, createdAtMs: 0 }), otherAccount)).toBeNull();
  });

  it('uploads members as placeholders unless the row is your own', () => {
    const own = toServerWrite(item('group_member', { id: 'm1', groupId: 'g1', userId: LOCAL, displayName: 'You', role: 'owner', leftAtMs: null, joinedAtMs: 0 }), ctx);
    expect(own?.kind === 'insert' && own.row).toMatchObject({ user_id: ME, role: 'owner', placeholder_name: null, display_name: 'Ana' });
    const someoneElse = toServerWrite(item('group_member', { id: 'm2', groupId: 'g1', userId: OTHER, displayName: 'Ben', role: 'owner', leftAtMs: null, joinedAtMs: 0 }), ctx);
    expect(someoneElse?.kind === 'insert' && someoneElse.row).toMatchObject({ user_id: null, role: 'member', placeholder_name: 'Ben' });
  });

  it("drops the old 'claimed-<id>' friend user id, which is not an account", () => {
    const write = toServerWrite(item('friend', { id: 'f1', ownerUserId: ME, friendUserId: 'claimed-f1', displayName: 'Sam', placeholderEmail: 's@example.com', claimedAtMs: 5, createdAtMs: 0 }), ctx);
    expect(write?.kind === 'insert' && write.row.friend_user_id).toBeNull();
  });

  it('sends only the changed fields of an update', () => {
    expect(toServerWrite(item('group_update', { archivedAt: 0 }, 'g1', 2), ctx)).toEqual({
      kind: 'update',
      table: 'groups',
      id: 'g1',
      fields: { archived_at: '1970-01-01T00:00:00.000Z' },
    });
  });

  it('sends a friend removal as removed_at only', () => {
    expect(toServerWrite(item('friend_update', { removedAtMs: 0 }, 'f1', 1), ctx)).toEqual({
      kind: 'update',
      table: 'friends',
      id: 'f1',
      fields: { removed_at: new Date(0).toISOString() },
    });
  });

  it('keeps personal entries on the phone', () => {
    expect(toServerWrite(item('personal_entry', { id: 'p1' }), ctx)).toBeNull();
  });
});
