/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ME = 'a0000000-0000-4000-8000-00000000000a';
type Row = Record<string, unknown>;
// A stand-in for the hosted project: two tables, unique keys, a parent check and a receive order.
const server = { spaces: [] as Row[], entries: [] as Row[], other: [] as string[], failDelete: false, clock: 0 };

function query(table: string) {
  const rows = () => (table === 'personal_spaces' ? server.spaces : table === 'personal_entries' ? server.entries : []);
  let after = '';
  // An update or delete, carried out once the row is named.
  let change: ((row: Row) => void) | null = null;
  const q = {
    update: (fields: Row) => {
      change = (row) => Object.assign(row, fields, { received_at: new Date(1e12 + server.clock++).toISOString() });
      return q;
    },
    delete: () => {
      change = (row) => {
        rows().splice(rows().indexOf(row), 1);
        if (table === 'personal_spaces') server.entries = server.entries.filter((e) => e.space_id !== row.id);
      };
      return q;
    },
    eq: (column: string, value: unknown) => {
      if (change) rows().filter((r) => r[column] === value).forEach(change);
      return q;
    },
    insert: async (row: Row) => {
      if (!table.startsWith('personal_')) {
        server.other.push(table);
        return { error: null };
      }
      const list = rows();
      if (list.some((r) => (row.id && r.id === row.id) || (row.idempotency_key && r.idempotency_key === row.idempotency_key))) {
        return { error: { code: '23505', message: 'dup' } };
      }
      if (table === 'personal_entries' && !server.spaces.some((s) => s.id === row.space_id)) return { error: { code: '42501', message: 'rls' } };
      list.push({ id: `b0000000-0000-4000-8000-${String(server.clock).padStart(12, '0')}`, ...row, received_at: new Date(1e12 + server.clock++).toISOString() });
      return { error: null };
    },
    select: () => q,
    or: (filter: string) => {
      after = /gt\."?([^",]+)/.exec(filter)?.[1] ?? '';
      return q;
    },
    gt: () => q,
    order: () => q,
    limit: async () => ({ data: rows().filter((r) => String(r.received_at) > after), error: null }),
    then: (done: (v: unknown) => void) => done({ data: rows(), error: null }),
  };
  return q;
}
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: ME, email: 'me@example.com', user_metadata: {} } } } }) },
    schema: () => ({
      from: query,
      rpc: async () => {
        if (server.failDelete) return { error: new Error('offline') };
        server.spaces.length = 0;
        server.entries.length = 0;
        return { error: null };
      },
    }),
  }),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, NativeModules: {} }));
vi.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} }));
vi.mock('../keystore', () => ({ getOrCreateDatabaseKey: async () => 'ab'.repeat(32), secureRandomHex: (n: number) => 'c'.repeat(n * 2), secureAuthStorage: {} }));
vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const raw = new DatabaseSync(':memory:');
    const db = {
      execAsync: async (sql: string) => raw.exec(sql),
      runAsync: async (sql: string, p: SQLInputValue[] = []) => ({ changes: Number(raw.prepare(sql).run(...p).changes) }),
      getAllAsync: async (sql: string, p: SQLInputValue[] = []) => raw.prepare(sql).all(...p),
      getFirstAsync: async (sql: string, p: SQLInputValue[] = []) => raw.prepare(sql).get(...p) ?? null,
      withTransactionAsync: async (task: () => Promise<void>) => {
        raw.exec('BEGIN');
        try {
          await task();
          raw.exec('COMMIT');
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      },
    };
    return db;
  },
}));

process.env.EXPO_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';

/** A fresh phone signed in to the same account. */
async function phone() {
  vi.resetModules();
  const db = await import('../localDb');
  const sync = await import('../supabaseClient');
  await db.linkLocalIdentity(ME);
  const space = await db.getOrCreateDefaultPersonalSpace(ME, 'CAD');
  const add = (key: string, over: Row = {}) =>
    db.appendLocalPersonalEntry({
      id: `capture-${key}`, idempotencyKey: key, spaceId: space.id, amountMinor: 500, currency: 'CAD', category: 'Dining', merchant: 'Cafe', monthKey: '2026-12',
      isReimbursable: false, reimbursementStatus: 'none', isMonthClosing: false, createdAtMs: 1, ...over,
    });
  return { db, sync, space, add };
}

beforeEach(() => {
  server.spaces.length = 0;
  server.entries.length = 0;
  server.other.length = 0;
  server.failDelete = false;
});

describe('filing captures', () => {
  it('a payment filed by an earlier version does not ask for its profile again', async () => {
    const p = await phone();
    await p.add('personal-capture-abc');
    await p.add('capture-route-def', { id: 'capture-def' });
    await p.add('typed by hand');
    expect((await p.db.listRoutedCaptureIds()).sort()).toEqual(['abc', 'def']);
  });
});

describe('recurring payments', () => {
  it('records each date once, follows a correction, and stops when switched off', async () => {
    const p = await phone();
    const start = Date.UTC(2026, 0, 31, 12);
    vi.useFakeTimers({ now: start, toFake: ['Date'] });
    try {
      await p.add('gym', { createdAtMs: start, monthKey: '2026-01', merchant: 'Gym' });
      const all = () => p.db.listLocalPersonalEntries();
      const gym = (await all())[0];
      await p.db.updateLocalPersonalEntry(gym, 'monthly', null);
      const later = Date.UTC(2026, 2, 31, 13);
      await p.db.runDuePersonalRecurring(later);
      await p.db.runDuePersonalRecurring(later);
      expect((await all()).map((e) => new Date(e.createdAtMs).toISOString().slice(0, 10)).sort()).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
      let [rule] = await p.db.listLocalPersonalRecurring();
      await p.db.updateLocalPersonalEntry({ ...gym, amountMinor: 900 }, 'monthly', rule);
      await p.db.runDuePersonalRecurring(Date.UTC(2026, 3, 30, 13));
      expect((await all()).map((e) => [e.monthKey, e.amountMinor]).sort()).toEqual([['2026-01', 900], ['2026-02', 500], ['2026-03', 500], ['2026-04', 900]]);
      // Another rhythm is the same recurring payment: entries it already recorded still belong to it.
      const id = rule.id;
      await p.db.updateLocalPersonalEntry({ ...gym, amountMinor: 900 }, 'yearly', rule);
      expect((await p.db.listLocalPersonalRecurring()).map((r) => [r.id, r.frequency])).toEqual([[id, 'yearly']]);
      [rule] = await p.db.listLocalPersonalRecurring();
      await p.db.updateLocalPersonalEntry({ ...gym, amountMinor: 900 }, null, rule);
      await p.db.runDuePersonalRecurring(Date.UTC(2027, 0, 1));
      expect(await all()).toHaveLength(4);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('archived groups', () => {
  it('come back when unarchived, and the upload says so', async () => {
    const p = await phone();
    const group = await p.db.createLocalGroup({ name: 'Home', createdBy: ME, ownerDisplayName: 'Me' });
    await p.db.archiveLocalGroup(group.id);
    await p.db.unarchiveLocalGroup(group.id);
    expect((await p.db.listLocalGroups()).map((g) => g.archivedAt)).toEqual([null]);
    // Oldest first, as they upload; two in the same millisecond keep the order they were queued in.
    const updates = (await p.db.listAllOutbox()).filter((o) => o.entityType === 'group_update').sort((a, b) => a.createdAtMs - b.createdAtMs);
    expect(updates.at(-1)?.payload).toMatchObject({ archivedAt: null });
  });
});

describe('personal sync', () => {
  it('is off by default: nothing personal is queued or uploaded', async () => {
    const p = await phone();
    await p.add('k1');
    await p.sync.flushOutboxToSupabase();
    expect((await p.db.listAllOutbox()).filter((o) => o.entityType.startsWith('personal'))).toEqual([]);
    expect(server.entries).toEqual([]);
  });

  it('turning it on uploads what is there, then each new entry once, and never a shared row', async () => {
    const p = await phone();
    await p.add('k1');
    await p.add('demo-1', { id: 'demo-1' });
    await p.sync.setPersonalSync(true);
    await p.add('k2', { kind: 'income', category: 'Salary', amountMinor: 250000 });
    await p.sync.flushOutboxToSupabase();
    await p.sync.flushOutboxToSupabase();
    expect(server.spaces.map((s) => [s.id, s.owner_user_id])).toEqual([[p.space.id, ME]]);
    expect(server.entries.map((e) => [e.idempotency_key, e.kind, e.amount_minor])).toEqual([
      ['k1', 'expense', 500],
      ['k2', 'income', 250000],
    ]);
    expect(server.other).toEqual([]);
    expect(await p.db.listLocalLedgerEntries()).toEqual([]);
  });

  it('a second phone gets the entries, ends with one default profile and no duplicates', async () => {
    const first = await phone();
    await first.add('k1', { kind: 'income' });
    await first.sync.setPersonalSync(true);
    await first.sync.flushOutboxToSupabase();
    const second = await phone();
    await second.add('k9');
    await second.sync.setPersonalSync(true);
    await second.sync.flushOutboxToSupabase();
    await second.sync.pullFromSupabase();
    const spaces = await second.db.listLocalPersonalSpaces();
    const entries = await second.db.listLocalPersonalEntries();
    expect(spaces).toHaveLength(1);
    expect(entries.map((e) => [e.idempotencyKey, e.kind, e.spaceId]).sort()).toEqual([
      ['k1', 'income', spaces[0].id],
      ['k9', 'expense', spaces[0].id],
    ]);
  });

  it('turning it off deletes the server copy, keeps the phone copy and stops uploads', async () => {
    const p = await phone();
    await p.add('k1');
    await p.sync.setPersonalSync(true);
    await p.sync.flushOutboxToSupabase();
    await p.sync.setPersonalSync(false);
    await p.add('k2');
    await p.sync.flushOutboxToSupabase();
    expect([server.spaces.length, server.entries.length]).toEqual([0, 0]);
    expect(await p.db.listLocalPersonalEntries()).toHaveLength(2);
    await p.sync.setPersonalSync(true);
    await p.sync.flushOutboxToSupabase();
    expect(server.entries).toHaveLength(2);
  });

  it('stays on when the server copy could not be deleted', async () => {
    const p = await phone();
    await p.sync.setPersonalSync(true);
    server.failDelete = true;
    await expect(p.sync.setPersonalSync(false)).rejects.toThrow('offline');
    expect(await p.db.isPersonalSyncOn()).toBe(true);
  });

  it('a phone notices that another phone deleted the copy, and does not upload it again', async () => {
    const p = await phone();
    await p.add('k1');
    await p.sync.setPersonalSync(true);
    await p.sync.flushOutboxToSupabase();
    server.spaces.length = 0;
    server.entries.length = 0;
    await p.add('k2');
    await p.sync.flushOutboxToSupabase();
    await p.sync.pullFromSupabase();
    expect(await p.db.isPersonalSyncOn()).toBe(false);
    await p.sync.flushOutboxToSupabase();
    expect(server.entries).toEqual([]);
    expect(await p.db.listLocalPersonalEntries()).toHaveLength(2);
  });

  it('a deleted profile goes from the server too and does not come back', async () => {
    const p = await phone();
    await p.sync.setPersonalSync(true);
    const trip = await p.db.createLocalPersonalSpace(ME, 'Trip', 'CAD');
    await p.add('k1');
    await p.db.appendLocalPersonalEntry({ ...(await p.db.listLocalPersonalEntries())[0], id: 't1', idempotencyKey: 'personal-capture-t1', spaceId: trip.id }, 'monthly');
    await p.sync.flushOutboxToSupabase();
    expect(server.spaces).toHaveLength(2);
    await p.db.deleteLocalPersonalSpace(trip.id);
    await p.sync.pullFromSupabase();
    expect((await p.db.listLocalPersonalSpaces()).map((s) => s.id)).toEqual([p.space.id]);
    await p.sync.flushOutboxToSupabase();
    await p.sync.pullFromSupabase();
    expect(server.spaces.map((s) => s.id)).toEqual([p.space.id]);
    expect((await p.db.listLocalPersonalEntries()).map((e) => e.idempotencyKey)).toEqual(['k1']);
    expect(await p.db.listLocalPersonalRecurring()).toEqual([]);
    // The captured payment stays filed instead of asking for a profile again.
    expect(await p.db.listRoutedCaptureIds()).toContain('t1');
  });

  it('a filed payment can be taken back and filed again, before or after it was uploaded', async () => {
    const p = await phone();
    await p.sync.setPersonalSync(true);
    await p.add('k1');
    const like = (await p.db.listLocalPersonalEntries())[0];
    const file = () => p.db.routeLocalCapture('cap1', p.space.id, { ...like, id: 'capture-cap1', idempotencyKey: 'capture-route-cap1' }, 'monthly');
    const keys = async () => [(await p.db.listLocalPersonalEntries()).map((e) => e.idempotencyKey).sort(), server.entries.map((e) => e.idempotency_key).sort()];
    await file();
    await p.db.unrouteLocalCapture('cap1');
    await p.sync.flushOutboxToSupabase();
    expect(await keys()).toEqual([['k1'], ['k1']]);
    await file();
    await p.sync.flushOutboxToSupabase();
    expect(await keys()).toEqual([['capture-route-cap1', 'k1'], ['capture-route-cap1', 'k1']]);
    await p.db.unrouteLocalCapture('cap1');
    // Still on the server at this point: a download must not bring it back.
    await p.sync.pullFromSupabase();
    await p.sync.flushOutboxToSupabase();
    expect(await keys()).toEqual([['k1'], ['k1']]);
    expect(await p.db.listLocalPersonalRecurring()).toEqual([]);
    expect(await p.db.listRoutedCaptureIds()).not.toContain('cap1');
    await p.db.unrouteLocalCapture('cap1');
    await file();
    await p.sync.flushOutboxToSupabase();
    expect(await keys()).toEqual([['capture-route-cap1', 'k1'], ['capture-route-cap1', 'k1']]);
  });

  it('a corrected entry reaches the other phone, and a correction still waiting here is kept', async () => {
    const first = await phone();
    await first.add('k1');
    await first.sync.setPersonalSync(true);
    await first.sync.flushOutboxToSupabase();
    const second = await phone();
    await second.sync.setPersonalSync(true);
    await second.sync.flushOutboxToSupabase();
    await second.sync.pullFromSupabase();
    const fix = async (p: typeof first, merchant: string, amountMinor: number) =>
      p.db.updateLocalPersonalEntry({ ...(await p.db.listLocalPersonalEntries())[0], merchant, amountMinor }, null, null);
    const seen = async (p: typeof first) => (await p.db.listLocalPersonalEntries()).map((e) => [e.merchant, e.amountMinor]);
    await fix(first, 'Bakery', 700);
    await fix(first, 'Bakery', 800);
    await first.sync.flushOutboxToSupabase();
    await second.sync.pullFromSupabase();
    expect(await seen(second)).toEqual([['Bakery', 800]]);
    await fix(second, 'Deli', 900);
    await fix(first, 'Bar', 100);
    await first.sync.flushOutboxToSupabase();
    await second.sync.pullFromSupabase();
    expect(await seen(second)).toEqual([['Deli', 900]]);
  });
});
