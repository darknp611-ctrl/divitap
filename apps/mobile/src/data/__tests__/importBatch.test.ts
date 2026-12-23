/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planImport, readImportFile, blockingParent, type ImportContext, type OutboxMutation } from '@divitap/core';
import { toServerWrite, type ServerRowContext } from '../serverRows';

// expo-sqlite has no Node build, so Node's own SQLite runs the real SQL of the data layer.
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
  openDatabaseAsync: async () => adapter(new DatabaseSync(':memory:')),
}));
vi.mock('../keystore', () => ({ getOrCreateDatabaseKey: async () => 'ab'.repeat(32), secureRandomHex: (n: number) => 'c'.repeat(n * 2) }));

const load = () => import('../localDb');
beforeEach(() => {
  vi.resetModules();
});

const ME = '11111111-1111-4111-8111-111111111111';
const GROUP = `Date,Description,Category,Cost,Currency,Avery,Sam,Jo
2025-03-01,Dinner,Food,30.00,CAD,20.00,-10.00,-10.00
2025-03-02,Sam paid Avery,Payment,10.00,CAD,-10.00,10.00,0.00`;
const FRIEND = `Date,Description,Category,Cost,Currency,Avery,Sam
2025-03-01,Dinner,Food,30.00,CAD,15.00,-15.00`;
const base: ImportContext = {
  selfId: ME, selfColumn: 'Avery', homeCurrency: 'CAD', friends: [], group: null, existing: [], picks: {}, keepLikelyRepeats: false,
};
const target = { selfId: ME, selfColumn: 'Avery', selfName: 'Avery', groupId: null, groupName: 'Imported', emails: {} };
const planFor = (csv: string, over: Partial<ImportContext> = {}) => planImport(readImportFile(csv, 'CAD'), { ...base, ...over });
const server: ServerRowContext = { sessionUserId: ME, sessionUserName: 'Avery', alias: null, friendUserIdById: new Map() };

describe('importLocally', () => {
  it('writes a new group, its people and entries, and queues them as one upload', async () => {
    const db = await load();
    await db.importLocally(planFor(GROUP), target);
    const [group] = await db.listLocalGroups();
    const members = await db.listLocalGroupMembers(group.id);
    const entries = await db.listLocalLedgerEntries();
    expect([group.name, members.map((m) => m.displayName).sort()]).toEqual(['Imported', ['Avery', 'Jo', 'Sam']]);
    expect(entries.map((e) => [e.kind, e.groupId, e.createdBy])).toEqual([['EXPENSE', group.id, ME], ['SETTLEMENT', group.id, ME]]);
    const sam = members.find((m) => m.displayName === 'Sam');
    expect(entries[1].payers[0].participantId).toBe(sam?.id);
    expect(entries[1].splits[0].participantId).toBe(ME);
    expect(entries[0].idempotencyKey).toContain(`csv-import-${group.id}-`);
    const queue = await db.listAllOutbox();
    expect(queue.map((q) => q.entityType)).toEqual(['import_batch']);

    const write = toServerWrite(queue[0], server);
    if (write?.kind !== 'rpc') throw new Error('expected one server call');
    const payload = write.args.payload as Record<string, Record<string, unknown>[]>;
    expect([payload.groups.length, payload.members.length, payload.friends.length, payload.entries.length]).toEqual([1, 3, 0, 2]);
    expect(payload.members[0]).toMatchObject({ user_id: ME, role: 'owner' }); // the owner first, or the server refuses the rest
  });

  it('puts a two-person file on the friend, adding the friend only when missing', async () => {
    const db = await load();
    await db.importLocally(planFor(FRIEND), target);
    const [sam] = await db.listLocalFriends();
    expect(await db.listLocalGroups()).toEqual([]);
    expect((await db.listLocalLedgerEntries())[0]).toMatchObject({ friendLinkId: sam.id, groupId: null });

    const friends = [{ id: sam.id, name: 'Sam', email: null }];
    const existing = (await db.listLocalLedgerEntries()).map((e) => ({ key: e.idempotencyKey, date: '', amountMinor: 0, currency: '', description: '' }));
    expect(planFor(FRIEND, { friends, existing }).blockers).toEqual([{ code: 'nothingNew' }]);
  });

  it('leaves nothing behind when one row fails', async () => {
    const db = await load();
    const plan = planFor(GROUP);
    const broken = { ...plan, entries: [plan.entries[0], { ...plan.entries[1], amountMinor: 1 }] };
    await expect(db.importLocally(broken, target)).rejects.toThrow('add up');
    expect([await db.listLocalGroups(), await db.listLocalLedgerEntries(), await db.listAllOutbox()]).toEqual([[], [], []]);
  });

  it('refuses a plan that still has something to settle', async () => {
    const db = await load();
    await expect(db.importLocally(planFor(GROUP, { selfColumn: null }), target)).rejects.toThrow();
  });

  it('later changes wait for the import, and the download does not hide its group', async () => {
    const db = await load();
    await db.importLocally(planFor(GROUP), target);
    const [group] = await db.listLocalGroups();
    const [batch] = await db.listAllOutbox();
    const later: OutboxMutation = { ...batch, id: 'later', idempotencyKey: 'later', entityType: 'ledger_entry', entityId: 'x', payload: { groupId: group.id } };
    expect(blockingParent(later, [batch, later])).toEqual({ parentKey: `group:${group.id}`, reason: 'pending' });
    expect(blockingParent(batch, [batch, later])).toBeNull();
    await db.archiveGroupsMissingFromServer(new Set());
    expect((await db.listLocalGroups())[0].archivedAt).toBeNull();
  });

  it('is not queued a second time, row by row, by the first upload of an account', async () => {
    const db = await load();
    await db.importLocally(planFor(GROUP), target);
    await db.backfillOutboxForAccount(ME);
    expect((await db.listAllOutbox()).map((q) => q.entityType)).toEqual(['import_batch']);
  });

  it('is not sent for someone else', async () => {
    const db = await load();
    await db.importLocally(planFor(GROUP), target);
    expect(toServerWrite((await db.listAllOutbox())[0], { ...server, sessionUserId: '22222222-2222-4222-8222-222222222222' })).toBeNull();
  });
});
