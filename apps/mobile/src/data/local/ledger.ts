import type * as SQLite from 'expo-sqlite';
import { entryForStore, type LedgerEntry } from '@divitap/core';
import { listFriendLinks } from './groups';
import { getLocalDb, inTransaction } from './schema';

/** The server refuses an entry that does not add up, and a refused row can never be repaired here. */
export function assertAddsUp(entry: LedgerEntry): void {
  // Comments, disputes and deletes carry no money.
  if (entry.kind === 'EXPENSE' || entry.kind === 'EDIT' || entry.kind === 'SETTLEMENT') {
    const paid = entry.payers.reduce((acc, p) => acc + p.paidMinor, 0);
    const owed = entry.splits.reduce((acc, x) => acc + x.shareMinor, 0);
    if (entry.amountMinor <= 0 || paid !== entry.amountMinor || owed !== entry.amountMinor) {
      throw new Error('Entry does not add up: payers and shares must both equal the amount');
    }
  }
}

/** One row, in the caller's transaction. */
export async function insertLedgerRow(db: Pick<SQLite.SQLiteDatabase, 'runAsync'>, entry: LedgerEntry): Promise<void> {
  await db.runAsync(
      `INSERT OR IGNORE INTO local_ledger_entries (
        id, idempotency_key, kind, target_entry_id, group_id, friend_link_id,
        created_by, amount_minor, currency, exchange_rate_micros, base_currency,
        recurring_rule_id, split_type, payers_json, splits_json, description, version, created_at_ms, category
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.idempotencyKey,
        entry.kind,
        entry.targetEntryId ?? null,
        entry.groupId ?? null,
        entry.friendLinkId ?? null,
        entry.createdBy,
        entry.amountMinor,
        entry.currency,
        entry.exchangeRateMicros,
        entry.baseCurrency ?? null,
        entry.recurringRuleId ?? null,
        entry.splitType ?? null,
        JSON.stringify(entry.payers),
        JSON.stringify(entry.splits),
        entry.description,
        entry.version,
        entry.createdAtMs,
        entry.category ?? null,
      ]
    );
}

export async function appendLocalLedgerEntry(entry: LedgerEntry): Promise<void> {
  await appendLocalLedgerEntries([entry]);
}

/** All of them or none: settling with a friend can touch several groups at once. */
export async function appendLocalLedgerEntries(entries: readonly LedgerEntry[]): Promise<void> {
  entries.forEach(assertAddsUp);
  const db = await getLocalDb();
  const links = entries.some((e) => e.friendLinkId) ? new Map((await listFriendLinks()).map((l) => [l.id, l])) : null;
  await inTransaction(db, async () => {
    for (const written of entries) {
      const link = written.friendLinkId ? links?.get(written.friendLinkId) : undefined;
      const entry = link ? entryForStore(written, link) : written;
    await insertLedgerRow(db, entry);
    await db.runAsync(
      `INSERT OR IGNORE INTO sync_outbox (
        id, idempotency_key, entity_type, entity_id, expected_version,
        payload_json, status, attempts, last_error, created_at_ms, updated_at_ms
      ) VALUES (?, ?, 'ledger_entry', ?, ?, ?, 'PENDING', 0, NULL, ?, ?)`,
      [
        `outbox-${entry.id}`,
        entry.idempotencyKey,
        entry.id,
        Math.max(0, entry.version - 1),
        JSON.stringify(entry),
        entry.createdAtMs,
        entry.createdAtMs,
      ]
    );
    }
  });
}

export async function listLocalLedgerEntries(): Promise<LedgerEntry[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    idempotency_key: string;
    kind: LedgerEntry['kind'];
    target_entry_id: string | null;
    group_id: string | null;
    friend_link_id: string | null;
    created_by: string;
    amount_minor: number;
    currency: string;
    exchange_rate_micros: number;
    base_currency: string | null;
    recurring_rule_id: string | null;
    category: string | null;
    split_type: LedgerEntry['splitType'];
    payers_json: string;
    splits_json: string;
    description: string;
    version: number;
    created_at_ms: number;
  }>(`SELECT * FROM local_ledger_entries ORDER BY created_at_ms ASC`);

  return rows.map((r) => ({
    id: r.id,
    idempotencyKey: r.idempotency_key,
    kind: r.kind,
    targetEntryId: r.target_entry_id,
    groupId: r.group_id,
    friendLinkId: r.friend_link_id,
    createdBy: r.created_by,
    amountMinor: r.amount_minor,
    currency: r.currency,
    exchangeRateMicros: r.exchange_rate_micros,
    baseCurrency: r.base_currency ?? null,
    recurringRuleId: r.recurring_rule_id ?? null,
    category: r.category ?? null,
    splitType: r.split_type,
    payers: JSON.parse(r.payers_json) as LedgerEntry['payers'],
    splits: JSON.parse(r.splits_json) as LedgerEntry['splits'],
    description: r.description,
    version: r.version,
    createdAtMs: r.created_at_ms,
  }));
}
