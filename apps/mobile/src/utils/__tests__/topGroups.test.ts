import { describe, expect, it } from 'vitest';
import type { LedgerEntry } from '@juvaru/core';
import { topGroupsByUsage } from '../topGroups';

const entry = (groupId: string | null, kind: LedgerEntry['kind'] = 'EXPENSE') =>
  ({ groupId, kind }) as LedgerEntry;

describe('topGroupsByUsage', () => {
  const groups = [
    { id: 'a', archivedAt: null },
    { id: 'b', archivedAt: null },
    { id: 'c', archivedAt: null },
    { id: 'd', archivedAt: null },
    { id: 'old', archivedAt: 123 },
  ];

  it('returns the three most-used active groups, most-used first', () => {
    const entries = [entry('c'), entry('c'), entry('c'), entry('b'), entry('b'), entry('d'), entry('old'), entry('old'), entry('old'), entry('old')];
    expect(topGroupsByUsage(groups, entries).map((g) => g.id)).toEqual(['c', 'b', 'd']);
  });

  it('ignores deletes and friend entries, and keeps list order on ties', () => {
    const entries = [entry('d', 'DELETE'), entry('d', 'DELETE'), entry(null)];
    expect(topGroupsByUsage(groups, entries).map((g) => g.id)).toEqual(['a', 'b', 'c']);
  });

  it('returns fewer when there are fewer groups', () => {
    expect(topGroupsByUsage([{ id: 'x' }], [])).toEqual([{ id: 'x' }]);
  });
});
