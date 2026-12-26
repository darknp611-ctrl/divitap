/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutboxMutation } from '@divitap/core';
import { createEntry } from './ledgerFixture';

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
vi.mock('../keystore', () => ({ getOrCreateDatabaseKey: async () => 'ab'.repeat(32), secureRandomHex: (n: number) => String(++tokens).padStart(n * 2, '0') }));

let tokens = 0;
const ME = '11111111-1111-4111-8111-111111111111';
const load = () => import('../localDb');
beforeEach(() => vi.resetModules());

describe('group name and icon', () => {
  it('are saved on the phone and queued as one edit the server accepts', async () => {
    const db = await load();
    const { toServerWrite } = await import('../serverRows');
    const g = await db.createLocalGroup({ name: 'Flat', createdBy: ME, ownerDisplayName: 'A' });
    await db.updateLocalGroupDetails(g.id, { name: 'Our flat', logo: 'icon:2' });
    expect(await db.listLocalGroups()).toMatchObject([{ name: 'Our flat', logo: 'icon:2', groupMode: 'standard' }]);
    const edit = (await db.listAllOutbox()).find((q) => q.entityType === 'group_update') as OutboxMutation;
    const write = toServerWrite(edit, { sessionUserId: ME, sessionUserName: 'A', alias: null, personalSync: false } as never);
    expect(write).toMatchObject({ kind: 'update', table: 'groups' });
    expect(JSON.stringify(write)).toContain('"name":"Our flat"');
    expect(JSON.stringify(write)).toContain('"logo":"icon:2"');
  });

  it('a change made by another member arrives, icon included', async () => {
    const db = await load();
    const g = await db.createLocalGroup({ name: 'Flat', createdBy: ME, ownerDisplayName: 'A' });
    await db.applyPulledRows('local_groups', [{ id: g.id, version: 5, values: ['New', ME, 'standard', null, null, 1, 'icon:4'] }]);
    expect(await db.listLocalGroups()).toMatchObject([{ name: 'New', logo: 'icon:4' }]);
  });
});

describe('several settlements at once', () => {
  it('are all saved, or none', async () => {
    const db = await load();
    const good = createEntry({ id: 'a', idempotencyKey: 'a' });
    // The second one cannot be stored, so the first must not stay behind.
    await expect(db.appendLocalLedgerEntries([good, createEntry({ id: 'b', idempotencyKey: 'b', description: { bad: 1 } as never })])).rejects.toThrow();
    expect(await db.listLocalLedgerEntries()).toEqual([]);
    expect(await db.listAllOutbox()).toEqual([]);
    await db.appendLocalLedgerEntries([good, createEntry({ id: 'b', idempotencyKey: 'b' })]);
    expect(await db.listLocalLedgerEntries()).toHaveLength(2);
    expect(await db.listAllOutbox()).toHaveLength(2);
  });
});

describe('balance link', () => {
  const summary = [{ fromName: 'B', toName: 'A', amountMinor: 500 }];
  const ask = { groupId: 'g1', title: 'Flat', currency: 'CAD', summary };

  it('is made once, then reused with fresh balances', async () => {
    const db = await load();
    const { openBalanceLink } = await import('../balanceLink');
    const publish = vi.fn(async () => true);
    const refresh = vi.fn(async () => true);
    const first = await openBalanceLink(ask, { publish, refresh });
    const again = await openBalanceLink({ ...ask, title: 'Our flat', summary: [] }, { publish, refresh });
    expect(again.shareToken).toBe(first.shareToken);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(await db.listLocalBalanceLinks()).toMatchObject([{ title: 'Our flat', summaryJson: '[]', revokedAtMs: null }]);
  });

  it('is replaced when the server no longer has it', async () => {
    const db = await load();
    const { openBalanceLink } = await import('../balanceLink');
    const first = await openBalanceLink(ask, { publish: async () => true, refresh: async () => true });
    const next = await openBalanceLink(ask, { publish: async () => true, refresh: async () => false });
    expect(next.id).not.toBe(first.id);
    expect((await db.listLocalBalanceLinks()).filter((l) => l.revokedAtMs === null)).toHaveLength(1);
  });

  it('is never shown when it did not reach the server, and an outage does not replace it', async () => {
    const db = await load();
    const { openBalanceLink } = await import('../balanceLink');
    await expect(openBalanceLink(ask, { publish: async () => false, refresh: async () => true })).rejects.toThrow();
    expect((await db.listLocalBalanceLinks()).filter((l) => l.revokedAtMs === null)).toHaveLength(0);
    const kept = await openBalanceLink(ask, { publish: async () => true, refresh: async () => true });
    const offline = async () => {
      throw new Error('Network request failed');
    };
    await expect(openBalanceLink(ask, { publish: async () => true, refresh: offline })).rejects.toThrow('Network');
    expect((await db.listLocalBalanceLinks()).filter((l) => l.revokedAtMs === null).map((l) => l.id)).toEqual([kept.id]);
  });
});
