/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEntry } from './ledgerFixture';

// expo-sqlite has no Node build, so Node's own SQLite runs the real SQL of the data layer.
let failOpen = false;
function adapter(raw: DatabaseSync) {
  const tick = () => new Promise<void>((r) => setTimeout(r, 0)); // the real calls are asynchronous
  const db = {
    execAsync: async (sql: string) => (await tick(), raw.exec(sql)),
    runAsync: async (sql: string, p: SQLInputValue[] = []) => (await tick(), { changes: Number(raw.prepare(sql).run(...p).changes) }),
    getAllAsync: async (sql: string, p: SQLInputValue[] = []) => (await tick(), raw.prepare(sql).all(...p)),
    getFirstAsync: async (sql: string, p: SQLInputValue[] = []) => (await tick(), raw.prepare(sql).get(...p) ?? null),
    withTransactionAsync: async (task: () => Promise<void>) => {
      await db.execAsync('BEGIN');
      try {
        await task();
        await db.execAsync('COMMIT');
      } catch (e) {
        await db.execAsync('ROLLBACK');
        throw e;
      }
    },
  };
  return db;
}
vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    if (failOpen) throw new Error('disk is busy');
    return adapter(new DatabaseSync(':memory:'));
  },
}));
vi.mock('../keystore', () => ({ getOrCreateDatabaseKey: async () => 'ab'.repeat(32), secureRandomHex: (n: number) => 'c'.repeat(n * 2) }));

const load = () => import('../localDb');
beforeEach(() => {
  vi.resetModules();
  failOpen = false;
});

describe('transactions (H-02)', () => {
  it('two saves at the same time are both kept', async () => {
    const db = await load();
    await Promise.all(['a', 'b', 'c', 'd'].map((id) => db.appendLocalLedgerEntry(createEntry({ id, idempotencyKey: id }))));
    expect((await db.listLocalLedgerEntries()).map((e) => e.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(await db.listAllOutbox()).toHaveLength(4);
  });

  it('one failing transaction does not block or undo the next', async () => {
    const db = await load();
    const conn = await db.getLocalDb();
    const [bad, good] = await Promise.allSettled([
      db.inTransaction(conn, async () => {
        throw new Error('boom');
      }),
      db.appendLocalLedgerEntry(createEntry({})),
    ]);
    expect([bad.status, good.status]).toEqual(['rejected', 'fulfilled']);
    expect(await db.listLocalLedgerEntries()).toHaveLength(1);
  });
});

describe('opening the database (M-10)', () => {
  it('works again after one failed open', async () => {
    const db = await load();
    failOpen = true;
    await expect(db.listLocalGroups()).rejects.toThrow('disk is busy');
    failOpen = false;
    expect(await db.listLocalGroups()).toEqual([]);
  });
});

describe('ledger entries', () => {
  it('refuses an entry whose shares do not match the amount (H-03)', async () => {
    const db = await load();
    await expect(db.appendLocalLedgerEntry(createEntry({ splits: [{ participantId: 'b', shareMinor: 1 }] }))).rejects.toThrow('add up');
    expect(await db.listAllOutbox()).toEqual([]);
  });

  it.each(['COMMENT', 'DISPUTE_OPEN', 'DISPUTE_RESOLVE', 'DELETE'] as const)('saves a %s, which has no amount or shares', async (kind) => {
    const db = await load();
    await db.appendLocalLedgerEntry(createEntry({}));
    await db.appendLocalLedgerEntry(createEntry({ id: 'n', idempotencyKey: 'n', kind, targetEntryId: 'e1', amountMinor: 0, payers: [], splits: [] }));
    expect(await db.listLocalLedgerEntries()).toHaveLength(2);
  });

  it('saving the same entry twice queues it once', async () => {
    const db = await load();
    await db.appendLocalLedgerEntry(createEntry({}));
    await db.appendLocalLedgerEntry(createEntry({}));
    expect(await db.listLocalLedgerEntries()).toHaveLength(1);
    expect(await db.listAllOutbox()).toHaveLength(1);
  });
});

describe('recurring rules (H-08, H-05)', () => {
  it('repeats with the same uneven shares and rate', async () => {
    const db = await load();
    const shares = [{ participantId: 'a', shareMinor: 700 }, { participantId: 'b', shareMinor: 300 }];
    await db.createLocalRecurringRule({
      description: 'Rent', amountMinor: 1_000, currency: 'EUR', splitType: 'exact', payerId: 'a', participantIds: ['a', 'b'],
      frequency: 'monthly', nextDueMs: Date.UTC(2027, 0, 31, 12), anchorDay: 31, active: true, createdBy: 'a', shares,
      exchangeRateMicros: 1_500_000, baseCurrency: 'CAD',
    });
    expect(await db.runDueRecurringRules(Date.UTC(2027, 2, 31, 12))).toBe(3);
    expect(await db.runDueRecurringRules(Date.UTC(2027, 2, 31, 12))).toBe(0);
    const entries = await db.listLocalLedgerEntries();
    expect(entries.map((e) => new Date(e.createdAtMs).getUTCDate())).toEqual([31, 28, 31]);
    for (const e of entries) expect(e).toMatchObject({ splits: shares, splitType: 'exact', exchangeRateMicros: 1_500_000, baseCurrency: 'CAD' });
  });
});

describe('downloads (H-10)', () => {
  it('a group comes back after leaving and joining again, though the server row did not change', async () => {
    const db = await load();
    const row = { id: 'g', version: 1, values: ['Trip', 'a', 'standard', null, null, 1, null] };
    await db.applyPulledRows('local_groups', [row]);
    await db.archiveGroupsMissingFromServer(new Set());
    expect((await db.listLocalGroups())[0].archivedAt).not.toBeNull();
    await db.applyPulledRows('local_groups', [row]);
    expect((await db.listLocalGroups())[0].archivedAt).toBeNull();
  });
});

describe('budgets and people (M-15, M-18)', () => {
  it('each month keeps its own budget', async () => {
    const db = await load();
    const dec = await db.upsertLocalBudget({ spaceId: 's', category: 'Food', limitMinor: 100, currency: 'USD', monthKey: '2026-12' });
    await db.upsertLocalBudget({ spaceId: 's', category: 'Food', limitMinor: 200, currency: 'USD', monthKey: '2027-01' });
    await db.upsertLocalBudget({ ...dec, limitMinor: 150 });
    expect((await db.listLocalBudgets()).map((b) => [b.monthKey, b.limitMinor]).sort()).toEqual([['2026-12', 150], ['2027-01', 200]]);
  });

  it('someone who left is still known by name, but not offered', async () => {
    const db = await load();
    const g = await db.createLocalGroup({ name: 'G', createdBy: 'a', ownerDisplayName: 'Ann', extraMemberNames: ['Bob'] });
    const bob = (await db.listLocalGroupMembers(g.id)).find((m) => m.displayName === 'Bob');
    await db.removeLocalGroupMember(bob?.id ?? '');
    expect((await db.listLocalGroupMembers(g.id)).map((m) => m.displayName)).toEqual(['Ann']);
    expect((await db.listFormerLocalGroupMembers()).map((m) => m.displayName)).toEqual(['Bob']);
  });
});

describe('upload queue (M-07, L-15)', () => {
  it('gives up after repeated refusals, and "Try again" starts fresh', async () => {
    const db = await load();
    await db.appendLocalLedgerEntry(createEntry({}));
    for (let i = 0; i < 20; i++) {
      const [item] = await db.listAllOutbox();
      await db.saveOutboxReconciliation(item, { status: 'TRANSIENT_ERROR', errorMessage: 'no', rejected: true }, i);
    }
    expect((await db.listAllOutbox())[0].status).toBe('FAILED');
    await db.retryOutboxItem((await db.listAllOutbox())[0].id);
    expect((await db.listAllOutbox())[0]).toMatchObject({ status: 'PENDING', rejections: 0 });
  });

  it('forgets uploads after 30 days, never waiting ones', async () => {
    const db = await load();
    await db.appendLocalLedgerEntry(createEntry({ id: 'old', idempotencyKey: 'old' }));
    await db.appendLocalLedgerEntry(createEntry({ id: 'waiting', idempotencyKey: 'waiting' }));
    const old = (await db.listAllOutbox()).find((o) => o.entityId === 'old');
    if (old) await db.saveOutboxReconciliation(old, { status: 'APPLIED', serverVersion: 1 }, 1);
    await db.pruneSyncedOutbox();
    expect((await db.listAllOutbox()).map((o) => o.entityId)).toEqual(['waiting']);
  });
});

describe('account deletion', () => {
  it('removes personal data and the upload queue', async () => {
    const db = await load();
    await db.appendLocalLedgerEntry(createEntry({}));
    await db.createLocalPersonalSpace('a', 'Home', 'USD');
    await db.deleteAndAnonymizeLocalData();
    expect(await db.listLocalPersonalSpaces()).toEqual([]);
    expect(await db.listAllOutbox()).toEqual([]);
  });
});
