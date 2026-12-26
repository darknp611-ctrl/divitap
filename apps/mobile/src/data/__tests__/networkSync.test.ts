/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEntry } from './ledgerFixture';

const ME = 'a0000000-0000-4000-8000-00000000000a';
const OTHER = 'b0000000-0000-4000-8000-00000000000b';
type Row = Record<string, unknown>;

/** A stand-in for PostgREST: filters, sorts and, like the hosted project, never returns more than 1,000 rows. */
const server = {
  tables: {} as Record<string, Row[]>,
  inserts: [] as { table: string; row: Row }[],
  refuse: new Set<string>(),
  requests: [] as string[],
  signOutFails: false,
  tier: null as Row | null,
};
let onAuth: (event: string) => void = () => {};

function query(table: string) {
  let rows = [...(server.tables[table] ?? [])];
  const cap = (n: number) => rows.slice(0, Math.min(n, 1000));
  const done = (n = Infinity) => {
    server.requests.push(table);
    return { data: cap(n), error: null };
  };
  const q = {
    select: () => q,
    insert: async (row: Row) => {
      if (server.refuse.has(table)) return { error: { code: '42501', message: 'new row violates row-level security' } };
      server.inserts.push({ table, row });
      return { error: null };
    },
    or: (filter: string) => {
      const [, column, at, id] = /^(\w+)\.gt\.([^,]+),and\(.*id\.gt\.([^)]+)\)$/.exec(filter) as RegExpExecArray;
      rows = rows.filter((r) => Date.parse(String(r[column])) > Date.parse(at) || (Date.parse(String(r[column])) === Date.parse(at) && String(r.id) > id));
      return q;
    },
    gt: (column: string, value: string) => {
      rows = rows.filter((r) => String(r[column]) > value);
      return q;
    },
    eq: (column: string, value: unknown) => {
      rows = rows.filter((r) => r[column] === value);
      return q;
    },
    order: (column: string) => {
      // The first order given is the main one, so a later one only breaks ties: a stable sort applied in reverse.
      const before = rows;
      rows = [...before].sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : 1));
      if (column === 'id' && before.length > 0 && before[0].updated_at) rows.sort((a, b) => (String(a.updated_at) < String(b.updated_at) ? -1 : String(a.updated_at) > String(b.updated_at) ? 1 : 0));
      return q;
    },
    limit: async (n: number) => done(n),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => void) => resolve(done()),
  };
  return q;
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: { user: { id: ME, email: 'me@example.com', user_metadata: {} } } } }),
      signOut: async () => {
        if (server.signOutFails) throw new Error('offline');
        onAuth('SIGNED_OUT');
        return { error: null };
      },
      onAuthStateChange: (cb: (event: string) => void) => {
        onAuth = cb;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
    schema: () => ({ from: query, rpc: async () => ({ error: null }) }),
  }),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, NativeModules: {} }));
vi.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} }));
vi.mock('../keystore', () => ({ getOrCreateDatabaseKey: async () => 'ab'.repeat(32), secureRandomHex: (n: number) => 'c'.repeat(n * 2) }));
vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const raw = new DatabaseSync(':memory:');
    return {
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
  },
}));
process.env.EXPO_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';

async function phone() {
  vi.resetModules();
  const db = await import('../localDb');
  const sync = await import('../supabaseClient');
  await db.linkLocalIdentity(ME);
  return { db, sync };
}
const groupRow = (n: number, at = n): Row => ({
  id: `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name: `Group ${n}`,
  created_by: OTHER,
  version: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: new Date(1.7e12 + at * 1000).toISOString(),
});

beforeEach(() => {
  server.tables = {};
  server.inserts = [];
  server.refuse.clear();
  server.requests = [];
  server.signOutFails = false;
});

describe('download', () => {
  it('reads every page, and starts the next run after the last row', async () => {
    const { db, sync } = await phone();
    server.tables.groups = Array.from({ length: 450 }, (_, i) => groupRow(i));
    await sync.pullFromSupabase();
    expect(await db.listLocalGroups()).toHaveLength(450);
    expect(await db.getAppSetting('pull_cursor_groups')).toMatchObject({ id: groupRow(449).id });
  });

  it('keeps rows that share one timestamp across a page border', async () => {
    const { db, sync } = await phone();
    server.tables.groups = Array.from({ length: 250 }, (_, i) => groupRow(i, 7));
    await sync.pullFromSupabase();
    expect(await db.listLocalGroups()).toHaveLength(250);
  });

  it('does not archive groups past the 1,000 rows one answer can hold', async () => {
    const { db, sync } = await phone();
    server.tables.groups = Array.from({ length: 1203 }, (_, i) => groupRow(i));
    await sync.pullFromSupabase();
    expect((await db.listLocalGroups()).filter((g) => g.archivedAt !== null)).toEqual([]);
  });

  it('archives a group the server no longer shows', async () => {
    const { db, sync } = await phone();
    server.tables.groups = [groupRow(1), groupRow(2)];
    await sync.pullFromSupabase();
    server.tables.groups = [groupRow(2)];
    await sync.pullFromSupabase();
    expect((await db.listLocalGroups()).filter((g) => g.archivedAt !== null).map((g) => g.id)).toEqual([groupRow(1).id]);
  });
});

describe('upload', () => {
  const withExpense = async () => {
    const p = await phone();
    const group = await p.db.createLocalGroup({ name: 'Flat', createdBy: ME, ownerDisplayName: 'Me', extraMemberNames: ['Sam'] });
    await p.db.appendLocalLedgerEntry(createEntry({ id: 'd0000000-0000-4000-8000-000000000001', idempotencyKey: 'k1', groupId: group.id, createdBy: ME }));
    return p;
  };

  it('sends the group, then its members, then the expense', async () => {
    const { sync } = await withExpense();
    expect(await sync.flushOutboxToSupabase()).toMatchObject({ pending: 0, transient: 0 });
    const order = server.inserts.map((i) => i.table);
    expect(order[0]).toBe('groups');
    expect(order[order.length - 1]).toBe('ledger_entries');
    expect(order.filter((t) => t === 'group_members').length).toBeGreaterThan(0);
    server.inserts = [];
    await sync.flushOutboxToSupabase();
    expect(server.inserts).toEqual([]);
  });

  it('holds the expense back while its group is refused, and loses nothing', async () => {
    const { db, sync } = await withExpense();
    server.refuse.add('groups');
    await sync.flushOutboxToSupabase();
    expect(server.inserts).toEqual([]);
    expect((await db.listAllOutbox()).filter((o) => o.entityType === 'ledger_entry' && o.status !== 'SYNCED')).toHaveLength(1);
  });
});

describe('a friend with an account', () => {
  const LINK = 'f0000000-0000-4000-8000-00000000000f';
  const friendRow = (extra: Row = {}): Row => ({
    id: LINK, owner_user_id: OTHER, friend_user_id: ME, display_name: 'Work friend', owner_name: 'Avery', version: 2,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-02-01T00:00:00.000Z', ...extra,
  });
  const lunch = {
    id: 'e0000000-0000-4000-8000-00000000000e', idempotency_key: 'their-key', entry_kind: 'EXPENSE', friend_link_id: LINK, created_by: OTHER,
    amount_minor: 500, currency: 'CAD', exchange_rate_micros: 1000000, payers_json: [{ participantId: OTHER, paidMinor: 500 }],
    splits_json: [{ participantId: LINK, shareMinor: 500 }], description: 'Lunch', version: 1,
    created_at: '2026-01-01T00:00:00.000Z', received_at: '2026-01-01T00:00:00.000Z',
  };

  it('downloads the entries from before the link, which the saved position would skip', async () => {
    const { db, sync } = await phone();
    await db.setAppSetting('pull_cursor_ledger_entries_v2', { at: '2026-03-01T00:00:00.000Z', id: LINK });
    server.tables.friends = [friendRow()];
    server.tables.ledger_entries = [lunch];
    await sync.pullFromSupabase();
    expect(await db.listFriendLinks()).toEqual([{ id: LINK, ownerUserId: OTHER, friendUserId: ME }]);
    expect((await db.listLocalLedgerEntries()).map((e) => e.description)).toEqual(['Lunch']);
  });

  it('sends what I add with both accounts in it, and never uploads the other person\'s row as mine', async () => {
    const { db, sync } = await phone();
    server.tables.friends = [friendRow()];
    await sync.pullFromSupabase();
    await db.appendLocalLedgerEntry(createEntry({
      id: 'd0000000-0000-4000-8000-000000000002', idempotencyKey: 'mine', groupId: null, friendLinkId: LINK, createdBy: ME, amountMinor: 300,
      payers: [{ participantId: ME, paidMinor: 300 }], splits: [{ participantId: LINK, shareMinor: 300 }],
    }));
    expect(await sync.flushOutboxToSupabase()).toMatchObject({ pending: 0 });
    expect(server.inserts.map((i) => i.table)).toEqual(['ledger_entries']);
    expect(server.inserts[0].row).toMatchObject({ counterparty_user_id: OTHER, friend_link_id: LINK, splits_json: [{ participantId: OTHER, shareMinor: 300 }] });
  });
});

describe('sign-out', () => {
  it('a sign-out that failed does not hide a session that ends later', async () => {
    const { sync } = await phone();
    let told = 0;
    sync.subscribeUnexpectedSignOut(() => (told += 1));
    await sync.signOut();
    expect(told).toBe(0);
    server.signOutFails = true;
    await expect(sync.signOut()).rejects.toThrow('offline');
    onAuth('SIGNED_OUT');
    expect(told).toBe(1);
  });
});

describe('plan', () => {
  const row = (over: Row = {}): Row => ({ user_id: ME, tier: 'premium', expires_at: null, ...over });
  it('comes from the server, and a lapsed one counts as free', async () => {
    const { sync } = await phone();
    const { refreshServerTier, getServerTier } = await import('../serverTier');
    void sync;
    expect(await getServerTier(ME)).toBe('free');
    server.tables.entitlements = [row()];
    await refreshServerTier();
    expect(await getServerTier(ME)).toBe('premium');
    expect(await getServerTier(OTHER)).toBe('free');
    server.tables.entitlements = [row({ expires_at: '2020-01-01T00:00:00Z' })];
    await refreshServerTier();
    expect(await getServerTier(ME)).toBe('free');
  });
});
