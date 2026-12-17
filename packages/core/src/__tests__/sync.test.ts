import { describe, expect, it } from 'vitest';
import {
  classifySyncError,
  enqueueOutbox,
  processRemoteMutation,
  reconcileOutboxItem,
  type OutboxMutation,
} from '../sync';

describe('offline sync outbox & two-device conflict handling', () => {
  const sampleItem = (idempotencyKey: string, expectedVersion = 0): OutboxMutation<{ amountMinor: number }> => ({
    id: `mut-${idempotencyKey}`,
    idempotencyKey,
    entityType: 'ledger_entry',
    entityId: 'exp-100',
    expectedVersion,
    payload: { amountMinor: 1500 },
    status: 'PENDING',
    attempts: 0,
    lastError: null,
    createdAtMs: 1000,
    updatedAtMs: 1000,
  });

  it('prevents duplicate queue entries and handles idempotent retries across reconnects', () => {
    let queue: OutboxMutation<{ amountMinor: number }>[] = [];
    const item = sampleItem('idem-abc', 0);
    queue = enqueueOutbox(queue, item);
    queue = enqueueOutbox(queue, item);
    expect(queue).toHaveLength(1);

    // Offline transient failure increments attempts and stays PENDING
    const retried = reconcileOutboxItem(
      queue[0],
      { status: 'TRANSIENT_ERROR', errorMessage: 'Offline' },
      2000
    );
    expect(retried.status).toBe('PENDING');
    expect(retried.attempts).toBe(1);

    // First delivery succeeds on server
    const firstDelivery = processRemoteMutation(retried, undefined);
    expect(firstDelivery.result.status).toBe('APPLIED');
    expect(firstDelivery.nextState.version).toBe(1);

    // Second retry of same idempotencyKey from another device or dropped ACK is deduplicated
    const duplicateDelivery = processRemoteMutation(retried, firstDelivery.nextState);
    expect(duplicateDelivery.result.status).toBe('DUPLICATE_IDEMPOTENCY');
    expect(duplicateDelivery.nextState.version).toBe(1);

    const synced = reconcileOutboxItem(retried, duplicateDelivery.result, 3000);
    expect(synced.status).toBe('SYNCED');
  });

  it('flags optimistic version conflict when two devices edit different versions', () => {
    const devA = sampleItem('idem-a', 0);
    const devB = sampleItem('idem-b', 0);

    const stateAfterA = processRemoteMutation(devA, undefined);
    expect(stateAfterA.result.status).toBe('APPLIED');

    const conflictB = processRemoteMutation(devB, stateAfterA.nextState);
    expect(conflictB.result.status).toBe('CONFLICT');

    const reconciledB = reconcileOutboxItem(devB, conflictB.result, 4000);
    expect(reconciledB.status).toBe('CONFLICT');
    expect(reconciledB.lastError).toContain('Expected v0, server at v1');
  });
});

describe('sync error classification', () => {
  const item: OutboxMutation = {
    id: 'mut-1',
    idempotencyKey: 'capture-route-abc',
    entityType: 'ledger_entry',
    entityId: 'exp-1',
    expectedVersion: 0,
    payload: {},
    status: 'PENDING',
    attempts: 0,
    createdAtMs: 1000,
    updatedAtMs: 1000,
  };

  it('treats a duplicate key as already uploaded', () => {
    expect(classifySyncError('23505', 'dup', 1).status).toBe('DUPLICATE_IDEMPOTENCY');
  });

  it('marks malformed rows as permanently failed instead of retrying forever', () => {
    const result = classifySyncError('22P02', 'invalid input syntax for type uuid');
    expect(result.status).toBe('PERMANENT_ERROR');
    const next = reconcileOutboxItem(item, result, 2000);
    expect(next.status).toBe('FAILED');
    expect(next.attempts).toBe(1);
    expect(next.lastError).toContain('invalid input');
  });

  it('keeps missing-parent and not-a-member errors pending with a readable reason', () => {
    for (const code of ['23503', '42501']) {
      const result = classifySyncError(code, 'raw');
      expect(result.status).toBe('TRANSIENT_ERROR');
      expect(result.errorMessage).toContain('group or friend');
    }
  });

  it('keeps unknown errors pending', () => {
    expect(classifySyncError(undefined, 'Network request failed').status).toBe('TRANSIENT_ERROR');
  });
});
