/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let raw: DatabaseSync;
let statements: string[] = [];
vi.mock('../keystore', () => ({ getOrCreateDatabaseKey: async () => 'ab'.repeat(32) }));
vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => ({
    execAsync: async (sql: string) => void (statements.push(sql), raw.exec(sql)),
    withTransactionAsync: async (task: () => Promise<void>) => task(),
    getFirstAsync: async (sql: string, p: SQLInputValue[] = []) => raw.prepare(sql).get(...p) ?? null,
  }),
}));

const open = async () => {
  vi.resetModules();
  statements = [];
  await (await import('../local/schema')).getLocalDb();
};
const version = () => (raw.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

describe('phone database versions', () => {
  beforeEach(() => {
    raw = new DatabaseSync(':memory:');
  });

  it('sets up a new phone once; the next start changes nothing', async () => {
    await open();
    expect(version()).toBeGreaterThan(0);
    await open();
    expect(statements.filter((s) => !s.startsWith('PRAGMA key'))).toEqual([]);
  });

  it('brings a phone from before versions up to date and keeps its rows', async () => {
    await open();
    raw.exec(`INSERT INTO local_groups (id, name, created_by, created_at_ms) VALUES ('g', 'Flat', 'me', 1); ALTER TABLE local_groups DROP COLUMN logo; ALTER TABLE local_friends DROP COLUMN owner_name; ALTER TABLE local_friends DROP COLUMN friend_removed_at_ms; PRAGMA user_version = 0`);
    await open();
    expect(raw.prepare('SELECT name, logo FROM local_groups').get()).toEqual({ name: 'Flat', logo: null });
    expect(version()).toBeGreaterThan(0);
  });
});
