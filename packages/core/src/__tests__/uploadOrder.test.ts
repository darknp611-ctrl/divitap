import { describe, expect, it } from 'vitest';
import type { OutboxEntityType, OutboxMutation, OutboxStatus } from '../sync';
import { blockingParent, outboxEntityKey, outboxParentKeys, sortForUpload } from '../uploadOrder';

let clock = 0;
const item = (
  id: string,
  entityType: OutboxEntityType,
  entityId: string,
  payload: Record<string, unknown> = {},
  status: OutboxStatus = 'PENDING'
): OutboxMutation => ({
  id,
  idempotencyKey: id,
  entityType,
  entityId,
  expectedVersion: 0,
  payload,
  status,
  attempts: 0,
  createdAtMs: ++clock,
  updatedAtMs: clock,
});

const queue = () => [
  item('exp', 'ledger_entry', 'e1', { groupId: 'g1' }),
  item('edit', 'ledger_entry', 'e2', { groupId: 'g1', targetEntryId: 'e1' }),
  item('rename', 'group_update', 'g1'),
  item('friend-exp', 'ledger_entry', 'e3', { friendLinkId: 'f1' }),
  item('member', 'group_member', 'm1', { groupId: 'g1' }),
  item('friend', 'friend', 'f1'),
  item('group', 'group', 'g1'),
];

describe('parent-first upload order', () => {
  it('puts every parent before its children, whatever the queue order', () => {
    // A fixed seed: a failing order can be repeated.
    let seed = 42;
    const next = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648);
    for (let round = 0; round < 20; round += 1) {
      const shuffled = queue()
        .map((item) => ({ item, at: next() }))
        .sort((a, b) => a.at - b.at)
        .map(({ item }) => item);
      const sorted = sortForUpload(shuffled);
      const position = new Map(sorted.map((q, i) => [outboxEntityKey(q), i]));
      for (const [i, q] of sorted.entries()) {
        for (const parent of outboxParentKeys(q)) {
          // An update's parent is its own insert, which must come first.
          const parentIndex = sorted.findIndex(
            (p) => outboxEntityKey(p) === parent && !p.entityType.endsWith('_update')
          );
          expect(parentIndex, `${q.id} after ${parent}`).toBeLessThan(i);
        }
      }
      expect(position.size).toBe(sorted.length - 1); // the rename shares its group's key
    }
  });

  it('holds a child while its parent is queued, and releases it once the parent synced', () => {
    const q = queue();
    const member = q.find((x) => x.id === 'member')!;
    expect(blockingParent(member, q)).toEqual({ parentKey: 'group:g1', reason: 'pending' });
    const afterSync = q.map((x) => (x.id === 'group' ? { ...x, status: 'SYNCED' as const } : x));
    expect(blockingParent(member, afterSync)).toBeNull();
  });

  it('marks children of a FAILED parent with the parent that failed', () => {
    const q = queue().map((x) => (x.id === 'friend' ? { ...x, status: 'FAILED' as const } : x));
    const friendExpense = q.find((x) => x.id === 'friend-exp')!;
    expect(blockingParent(friendExpense, q)).toEqual({ parentKey: 'friend:f1', reason: 'failed' });
  });

  it('does not wait for parents that are not queued (already on the server)', () => {
    const lone = item('lone', 'ledger_entry', 'e9', { groupId: 'g-server', targetEntryId: 'e-server' });
    expect(blockingParent(lone, [lone])).toBeNull();
  });

  it('waits for the original entry before an edit, and for the insert before an update', () => {
    const q = queue();
    expect(blockingParent(q.find((x) => x.id === 'edit')!, q.filter((x) => x.id !== 'group'))).toEqual({
      parentKey: 'ledger_entry:e1',
      reason: 'pending',
    });
    expect(blockingParent(q.find((x) => x.id === 'rename')!, q)).toEqual({ parentKey: 'group:g1', reason: 'pending' });
    // An update never blocks another update of the same row.
    const twoRenames = [item('r1', 'group_update', 'g2'), item('r2', 'group_update', 'g2')];
    expect(blockingParent(twoRenames[1], twoRenames)).toBeNull();
  });
});
