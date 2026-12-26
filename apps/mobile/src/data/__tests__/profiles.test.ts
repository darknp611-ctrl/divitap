import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<{ sql: string; params: unknown[] }> = [];
const fakeDb = {
  getAllAsync: async () => [],
  runAsync: async (sql: string, params: unknown[]) => {
    calls.push({ sql, params });
    return { changes: 1 };
  },
};
vi.mock('../local/schema', () => ({ getLocalDb: async () => fakeDb, inTransaction: async (_db: unknown, task: () => Promise<void>) => task() }));
vi.mock('../local/outbox', () => ({ placeholderOwnedBy: async (id: string) => id, queuePersonal: async () => {} }));

import { addPendingPayment, createLocalPersonalSpace, routeLocalCapture, routePendingPayment } from '../local/personal';

describe('profiles and capture routing', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('stores the profile kind', async () => {
    const sp = await createLocalPersonalSpace('u', ' Card ', 'cad', 'debt');
    expect(sp).toMatchObject({ name: 'Card', currency: 'CAD', kind: 'debt' });
    expect(calls[0].sql).toContain('kind');
    expect(calls[0].params).toContain('debt');
  });

  it('defaults to a standard profile', async () => {
    expect((await createLocalPersonalSpace('u', 'Home', 'USD')).kind).toBe('standard');
  });

  it('routing appends the entry and records the route, never touching the capture', async () => {
    await routeLocalCapture('cap1', 'sp1', {
      id: 'capture-cap1', idempotencyKey: 'capture-route-cap1', spaceId: 'sp1', amountMinor: 500, currency: 'CAD',
      category: 'General', merchant: 'x', monthKey: '2026-05', isReimbursable: false, reimbursementStatus: 'none',
      isMonthClosing: false, createdAtMs: 1,
    });
    expect(calls[0].sql).toContain('INSERT OR IGNORE INTO local_personal_entries');
    expect(calls[1].sql).toContain('local_capture_routes');
    expect(calls.some((c) => /local_capture_inbox/.test(c.sql))).toBe(false);
  });

  it('a hand-captured payment starts with no profile and is routed by appending an entry', async () => {
    await addPendingPayment({ id: 'p1', amountMinor: 650, currency: 'CAD', merchant: 'Tim Hortons', category: 'Food', monthKey: '2026-12', createdAtMs: 1 });
    expect(calls[0].sql).toContain('local_pending_payments');
    expect(calls[0].sql).not.toContain('routed_space_id');
    calls.length = 0;
    await routePendingPayment('p1', 'sp1', {
      id: 'capture-p1', idempotencyKey: 'capture-route-p1', spaceId: 'sp1', amountMinor: 650, currency: 'CAD', category: 'Food',
      merchant: 'Tim Hortons', monthKey: '2026-12', isReimbursable: false, reimbursementStatus: 'none', isMonthClosing: false, createdAtMs: 1,
    });
    expect(calls[0].sql).toContain('INSERT OR IGNORE INTO local_personal_entries');
    expect(calls[1].sql).toContain('UPDATE local_pending_payments SET routed_space_id');
  });

  it('stores paid-from on a debt payment', async () => {
    const { appendLocalPersonalEntry } = await import('../local/personal');
    await appendLocalPersonalEntry({
      id: 'x', idempotencyKey: 'k', spaceId: 's', amountMinor: 1, currency: 'CAD', category: 'Debt payment', merchant: 'Payment',
      monthKey: '2026-12', isReimbursable: false, reimbursementStatus: 'none', isMonthClosing: false, createdAtMs: 1, kind: 'income', paidFrom: 'Debit',
    });
    expect(calls[0].params).toContain('Debit');
  });
});
