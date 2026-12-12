import { describe, expect, it } from 'vitest';
import {
  isAfterCursor,
  pullStart,
  PULL_OVERLAP_MS,
  resolveClaimedMembers,
  shouldTakeRemote,
  type PullCursor,
} from '../pull';
import type { LedgerEntry } from '../ledger';

/** The server's keyset page: rows after the cursor, ordered by (at, id). */
function serverPage(rows: PullCursor[], cursor: PullCursor | null, limit: number): PullCursor[] {
  return rows
    .filter((r) => isAfterCursor(r, cursor))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : 1))
    .slice(0, limit);
}

describe('download paging', () => {
  it('gets all 250 rows that share one timestamp and stops', () => {
    const at = '2026-12-12T10:00:00.000Z';
    const rows = Array.from({ length: 250 }, (_, i) => ({ at, id: `id-${String(i).padStart(3, '0')}` }));
    const seen = new Set<string>();
    let cursor: PullCursor | null = null;
    for (let pages = 0; pages < 10; pages += 1) {
      const page = serverPage(rows, cursor, 200);
      if (page.length === 0) break;
      page.forEach((r) => seen.add(r.id));
      cursor = page[page.length - 1];
    }
    expect(seen.size).toBe(250);
  });

  it('re-reads the overlap window, and applying a page twice changes nothing', () => {
    const cursor = { at: '2026-12-12T10:00:00.000Z', id: 'z' };
    const start = pullStart(cursor);
    expect(Date.parse(cursor.at) - Date.parse(start!.at)).toBe(PULL_OVERLAP_MS);
    // The id goes to a uuid column: it must be a uuid that sorts before every real one, never ''.
    expect(start!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(isAfterCursor({ at: start!.at, id: '00000000-0000-4000-8000-000000000001' }, start)).toBe(true);
    // Keyed apply (INSERT OR IGNORE on the idempotency key): a repeat is a no-op, an existing row stays.
    const local = new Map([['k1', 'original']]);
    const apply = (page: [string, string][]) => page.forEach(([k, v]) => !local.has(k) && local.set(k, v));
    apply([['k1', 'changed'], ['k2', 'new']]);
    apply([['k1', 'changed'], ['k2', 'new']]);
    expect([...local]).toEqual([['k1', 'original'], ['k2', 'new']]);
  });
});

describe('version merge', () => {
  it('takes a higher remote version, keeps local on equal or lower, takes anything new', () => {
    expect(shouldTakeRemote(2, 3)).toBe(true);
    expect(shouldTakeRemote(3, 3)).toBe(false);
    expect(shouldTakeRemote(4, 3)).toBe(false);
    expect(shouldTakeRemote(null, 1)).toBe(true);
  });
});

describe('claimed members', () => {
  it("counts a member's share for the account that claimed the member", () => {
    const entry = {
      id: 'e',
      payers: [{ participantId: 'owner-uid', paidMinor: 3000 }],
      splits: [
        { participantId: 'owner-uid', shareMinor: 1500 },
        { participantId: 'member-sam', shareMinor: 1500 },
      ],
    } as unknown as LedgerEntry;
    const out = resolveClaimedMembers(entry, new Map([['member-sam', 'joiner-uid']]));
    expect(out.splits.map((s) => s.participantId)).toEqual(['owner-uid', 'joiner-uid']);
    expect(out.splits.map((s) => s.shareMinor)).toEqual([1500, 1500]);
  });
});
