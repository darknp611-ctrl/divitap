import * as SQLite from 'expo-sqlite';
import { type LedgerEntry, shouldTakeRemote } from '@divitap/core';
import { getLocalDb, inTransaction } from './schema';

const PULLED_COLUMNS = {
  local_groups: ['name', 'created_by', 'group_mode', 'trip_currency', 'archived_at', 'created_at_ms', 'logo'],
  local_group_members: ['group_id', 'user_id', 'display_name', 'role', 'left_at_ms', 'joined_at_ms'],
  local_friends: ['owner_user_id', 'friend_user_id', 'display_name', 'placeholder_email', 'claimed_at_ms', 'created_at_ms', 'removed_at_ms', 'owner_name', 'friend_removed_at_ms'],
} as const;
const UPDATE_TYPE = {
  local_groups: 'group_update',
  local_group_members: 'group_member_update',
  local_friends: 'friend_update',
} as const;

/**
 * Applies downloaded groups, members or friends: a higher server version replaces the local row, an
 * equal or lower one is ignored. A queued local edit based on an older version becomes a CONFLICT.
 * Nothing here is queued for upload.
 */
export async function applyPulledRows(
  table: keyof typeof PULLED_COLUMNS,
  rows: ReadonlyArray<{ id: string; version: number; values: readonly SQLite.SQLiteBindValue[] }>
): Promise<number> {
  const db = await getLocalDb();
  const cols = PULLED_COLUMNS[table];
  let applied = 0;
  await inTransaction(db, async () => {
    for (const row of rows) {
      const local = await db.getFirstAsync<{ version: number }>(`SELECT version FROM ${table} WHERE id = ?`, [row.id]);
      if (!shouldTakeRemote(local?.version ?? null, row.version)) continue;
      await db.runAsync(
        `INSERT INTO ${table} (id, ${cols.join(', ')}, version) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)
         ON CONFLICT(id) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}, version = excluded.version`,
        [row.id, ...row.values, row.version]
      );
      await db.runAsync(
        `UPDATE sync_outbox SET status = 'CONFLICT', last_error = 'Changed on another device', updated_at_ms = ?
         WHERE entity_type = ? AND entity_id = ? AND status IN ('PENDING', 'FAILED') AND expected_version < ?`,
        [Date.now(), UPDATE_TYPE[table], row.id, row.version]
      );
      applied += 1;
    }
  });
  return applied;
}

/** Adds downloaded ledger rows. Append-only: a row already here (same idempotency key) is never changed. */
export async function applyPulledLedgerEntries(entries: readonly LedgerEntry[]): Promise<number> {
  const db = await getLocalDb();
  let applied = 0;
  await inTransaction(db, async () => {
    for (const e of entries) {
      const res = await db.runAsync(
        `INSERT OR IGNORE INTO local_ledger_entries (
          id, idempotency_key, kind, target_entry_id, group_id, friend_link_id, created_by, amount_minor, currency,
          exchange_rate_micros, base_currency, recurring_rule_id, split_type, payers_json, splits_json, description,
          version, created_at_ms, category
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          e.id,
          e.idempotencyKey,
          e.kind,
          e.targetEntryId ?? null,
          e.groupId ?? null,
          e.friendLinkId ?? null,
          e.createdBy,
          e.amountMinor,
          e.currency,
          e.exchangeRateMicros,
          e.baseCurrency ?? null,
          e.recurringRuleId ?? null,
          e.splitType ?? null,
          JSON.stringify(e.payers),
          JSON.stringify(e.splits),
          e.description,
          e.version,
          e.createdAtMs,
          e.category ?? null,
        ]
      );
      applied += res.changes;
    }
  });
  return applied;
}

/**
 * Archives local groups the server no longer returns (left or removed). A group whose upload is still
 * queued or failed is kept: the server simply has not seen it yet. History stays on the device.
 * Version 0 lets the server's row win again if you rejoin, even though it did not change meanwhile.
 */
export async function archiveGroupsMissingFromServer(serverGroupIds: ReadonlySet<string>): Promise<void> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT g.id FROM local_groups g
     WHERE g.archived_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM sync_outbox o WHERE o.entity_type IN ('group', 'import_batch') AND o.entity_id = g.id AND o.status <> 'SYNCED')`
  );
  const now = Date.now();
  for (const { id } of rows) {
    if (!serverGroupIds.has(id)) await db.runAsync(`UPDATE local_groups SET archived_at = ?, version = 0 WHERE id = ?`, [now, id]);
  }
}
