import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<{ sql: string; params: unknown[] }> = [];
const fakeDb = {
  getAllAsync: async () => [],
  runAsync: async (sql: string, params: unknown[]) => {
    calls.push({ sql, params });
    return { changes: 1 };
  },
};
vi.mock('../local/schema', () => ({ getLocalDb: async () => fakeDb }));
vi.mock('../local/outbox', () => ({ placeholderOwnedBy: async (id: string) => id }));

import { createLocalPersonalSpace, routeLocalCapture } from '../local/personal';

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
});
