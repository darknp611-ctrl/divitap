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
  const q = {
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
});
