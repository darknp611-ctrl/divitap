import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Space {
  id: string;
  owner_user_id: string;
  name: string;
  currency: string;
  created_at_ms: number;
}
let spaces: Space[] = [];
const moved: Array<[string, string, string]> = [];

const fakeDb = {
  getAllAsync: async (sql: string) => {
    await Promise.resolve(); // yield, like a real driver, so racing callers interleave
    return sql.includes('FROM local_personal_spaces') ? spaces.map((s) => ({ ...s })).sort((a, b) => a.created_at_ms - b.created_at_ms || a.id.localeCompare(b.id)) : [];
  },
  runAsync: async (sql: string, params: unknown[]) => {
    await Promise.resolve();
    if (sql.startsWith('INSERT INTO local_personal_spaces')) {
      const [id, owner, name, currency, at] = params as [string, string, string, string, number];
      spaces.push({ id, owner_user_id: owner, name, currency, created_at_ms: at });
    } else if (sql.startsWith('UPDATE')) {
      moved.push([sql.includes('entries') ? 'entries' : sql.includes('recurring') ? 'recurring' : 'budgets', params[0] as string, params[1] as string]);
    } else if (sql.startsWith('DELETE FROM local_personal_spaces')) {
      spaces = spaces.filter((s) => s.id !== params[0]);
    }
  },
};
vi.mock('../local/schema', () => ({ getLocalDb: async () => fakeDb, inTransaction: async (_db: unknown, task: () => Promise<void>) => task() }));
vi.mock('../local/outbox', () => ({ placeholderOwnedBy: async (id: string) => id, queuePersonal: async () => {} }));

import { getOrCreateDefaultPersonalSpace } from '../local/personal';

describe('default personal space', () => {
  beforeEach(() => {
    spaces = [];
    moved.length = 0;
  });

  it('creates exactly one space when several refreshes race at start-up', async () => {
    const all = await Promise.all(Array.from({ length: 6 }, () => getOrCreateDefaultPersonalSpace('u1', 'CAD')));
    expect(spaces).toHaveLength(1);
    expect(new Set(all.map((s) => s.id)).size).toBe(1);
  });

  it('folds existing duplicates into the first space and moves their entries, budgets and recurring payments', async () => {
    spaces = [
      { id: 'a', owner_user_id: 'u1', name: 'Personal Budget', currency: 'CAD', created_at_ms: 1 },
      { id: 'b', owner_user_id: 'u1', name: 'Personal Budget', currency: 'CAD', created_at_ms: 2 },
      { id: 'c', owner_user_id: 'u1', name: 'Side Business', currency: 'CAD', created_at_ms: 3 },
    ];
    const s = await getOrCreateDefaultPersonalSpace('u1', 'CAD');
    expect(s.id).toBe('a');
    expect(spaces.map((x) => x.id)).toEqual(['a', 'c']);
    expect(moved).toEqual([
      ['entries', 'a', 'b'],
      ['budgets', 'a', 'b'],
      ['recurring', 'a', 'b'],
    ]);
  });

  it('never merges spaces the user named themselves', async () => {
    spaces = [
      { id: 'a', owner_user_id: 'u1', name: 'Personal Budget', currency: 'CAD', created_at_ms: 1 },
      { id: 'b', owner_user_id: 'u1', name: 'Travel fund', currency: 'CAD', created_at_ms: 2 },
    ];
    await getOrCreateDefaultPersonalSpace('u1', 'CAD');
    expect(spaces).toHaveLength(2);
    expect(moved).toHaveLength(0);
  });
});
