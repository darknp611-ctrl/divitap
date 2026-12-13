import { describe, expect, it } from 'vitest';
import {
  enqueueOutbox,
  processRemoteMutation,
  reconcileOutboxItem,
  splitEqual,
  type LedgerEntry,
  type OutboxMutation,
} from '@divitap/core';

describe('Phase 1 Task 3 mobile offline outbox invariants', () => {
  it('supports offline queue -> retry idempotency -> sync reconciliation', () => {
    const entry: LedgerEntry = {
      id: 'exp-mobile-1',
      idempotencyKey: 'idem-mobile-1',
      kind: 'EXPENSE',
      groupId: 'grp-1',
      createdBy: 'user-a',
      amountMinor: 1500,
      currency: 'USD',
      exchangeRateMicros: 1_000_000,
      splitType: 'equal',
      payers: [{ participantId: 'user-a', paidMinor: 1500 }],
      splits: splitEqual(1500, ['user-a', 'user-b']),
      description: 'Groceries',
      version: 1,
      createdAtMs: 1_765_200_000_000,
    };

    const mutation: OutboxMutation<LedgerEntry> = {
      id: 'out-1',
      idempotencyKey: entry.idempotencyKey,
      entityType: 'ledger_entry',
      entityId: entry.id,
      expectedVersion: 0,
      payload: entry,
      status: 'PENDING',
      attempts: 0,
      createdAtMs: entry.createdAtMs,
      updatedAtMs: entry.createdAtMs,
    };

    const queue = enqueueOutbox([], mutation);
    expect(queue).toHaveLength(1);

    const first = processRemoteMutation(queue[0], undefined);
    const second = processRemoteMutation(queue[0], first.nextState);
    expect(second.result.status).toBe('DUPLICATE_IDEMPOTENCY');

    const finalItem = reconcileOutboxItem(queue[0], second.result, entry.createdAtMs + 5000);
    expect(finalItem.status).toBe('SYNCED');
  });
});
