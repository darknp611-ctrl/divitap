import type { LedgerEntry } from './ledger';

/** Where a table's download stopped: the sort key and id of the last row applied (Design 3). */
export interface PullCursor {
  readonly at: string;
  readonly id: string;
}

/** Re-read window before the cursor: catches rows whose transaction committed after a later timestamp. */
export const PULL_OVERLAP_MS = 2 * 60 * 1000;
export const PULL_PAGE_SIZE = 200;

/** True when a row (sort key `at`, then `id`) comes after the cursor; the server filter uses the same rule. */
export function isAfterCursor(row: PullCursor, cursor: PullCursor | null): boolean {
  if (!cursor) return true;
  const a = Date.parse(row.at);
  const c = Date.parse(cursor.at);
  return a > c || (a === c && row.id > cursor.id);
}

/** Lowest uuid: every id compares after it. The server column is a uuid, so '' would be refused. */
export const MIN_UUID = '00000000-0000-0000-0000-000000000000';

/** Start of a run: the saved cursor moved back by the overlap window. */
export function pullStart(cursor: PullCursor | null): PullCursor | null {
  if (!cursor) return null;
  return { at: new Date(Date.parse(cursor.at) - PULL_OVERLAP_MS).toISOString(), id: MIN_UUID };
}

/** PostgREST `or` filter for rows after the cursor, keyed on `column` then `id`. */
export function cursorFilter(column: string, cursor: PullCursor): string {
  return `${column}.gt.${cursor.at},and(${column}.eq.${cursor.at},id.gt.${cursor.id})`;
}

/** Higher version wins; equal keeps the local row (Design 3). */
export function shouldTakeRemote(localVersion: number | null, remoteVersion: number): boolean {
  return localVersion === null || remoteVersion > localVersion;
}

/**
 * Maps group-member ids in an entry to the account that claimed the member, so a split written for
 * "Sam" counts for Sam's account once Sam joins. Unclaimed members keep their member id.
 */
export function resolveClaimedMembers(
  entry: LedgerEntry,
  userIdByMemberId: ReadonlyMap<string, string>
): LedgerEntry {
  if (userIdByMemberId.size === 0) return entry;
  const map = (id: string) => userIdByMemberId.get(id) ?? id;
  return {
    ...entry,
    payers: entry.payers.map((p) => ({ ...p, participantId: map(p.participantId) })),
    splits: entry.splits.map((s) => ({ ...s, participantId: map(s.participantId) })),
  };
}
