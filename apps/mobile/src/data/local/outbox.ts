import * as SQLite from 'expo-sqlite';
import { importBatchKeys, LOCAL_PLACEHOLDER_USER_ID, reconcileOutboxItem, type OutboxMutation, type SyncTransportResult } from '@divitap/core';
import { listLocalFriends, listLocalGroups } from './groups';
import { getLocalIdentity } from './identity';
import { getLocalDb, inTransaction } from './schema';
import { getAppSetting } from './settings';
import { DEMO_PREFIX, type LocalGroupMember } from './types';

export async function listAllOutbox(): Promise<OutboxMutation[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    idempotency_key: string;
    entity_type: OutboxMutation['entityType'];
    entity_id: string;
    expected_version: number;
    payload_json: string;
    status: OutboxMutation['status'];
    attempts: number;
    rejections: number;
    last_error: string | null;
    created_at_ms: number;
    updated_at_ms: number;
  }>(`SELECT * FROM sync_outbox ORDER BY created_at_ms DESC`);

  return rows.map((r) => ({
    id: r.id,
    idempotencyKey: r.idempotency_key,
    entityType: r.entity_type,
    entityId: r.entity_id,
    expectedVersion: r.expected_version,
    payload: JSON.parse(r.payload_json) as unknown,
    status: r.status,
    attempts: r.attempts,
    rejections: r.rejections,
    lastError: r.last_error,
    createdAtMs: r.created_at_ms,
    updatedAtMs: r.updated_at_ms,
  }));
}

export async function saveOutboxReconciliation(
  item: OutboxMutation,
  result: SyncTransportResult,
  nowMs: number
): Promise<OutboxMutation> {
  const updated = reconcileOutboxItem(item, result, nowMs);
  const db = await getLocalDb();
  await db.runAsync(
    `UPDATE sync_outbox SET status = ?, attempts = ?, rejections = ?, last_error = ?, updated_at_ms = ? WHERE id = ?`,
    [updated.status, updated.attempts, updated.rejections ?? 0, updated.lastError ?? null, updated.updatedAtMs, updated.id]
  );
  return updated;
}


/** The placeholder id when it belongs to userId (rows written before sign-in), else userId itself. */
export async function placeholderOwnedBy(userId: string): Promise<string> {
  const alias = await getLocalIdentity();
  return alias?.userId === userId ? LOCAL_PLACEHOLDER_USER_ID : userId;
}

type OutboxWriter = Pick<SQLite.SQLiteDatabase, 'runAsync'>;

/**
 * Queues an upload in the caller's transaction, so the local write and its outbox row commit together.
 * Ids are deterministic: a repeat (or the backfill) never queues the same change twice.
 */
export async function queueOutbox(
  db: OutboxWriter,
  entityType: OutboxMutation['entityType'],
  entityId: string,
  payload: unknown,
  expectedVersion = 0
): Promise<void> {
  const key = expectedVersion > 0 ? `${entityType}:${entityId}:v${expectedVersion}` : `${entityType}:${entityId}`;
  const now = Date.now();
  await db.runAsync(
    `INSERT OR IGNORE INTO sync_outbox (
      id, idempotency_key, entity_type, entity_id, expected_version,
      payload_json, status, attempts, last_error, created_at_ms, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, NULL, ?, ?)`,
    [`outbox-${key}`, key, entityType, entityId, expectedVersion, JSON.stringify(payload), now, now]
  );
}

/** Personal data is uploaded only while the owner of this phone's data has turned personal sync on. */
export async function isPersonalSyncOn(): Promise<boolean> {
  const userId = await getAppSetting<string>('personal_sync_user');
  return userId !== null && (await getLocalIdentity())?.userId === userId;
}

/** Queues a personal profile or entry when personal sync is on. Sample rows always stay on the phone. */
export async function queuePersonal(db: OutboxWriter, entityType: 'personal_space' | 'personal_entry' | 'personal_entry_update' | 'personal_entry_delete' | 'personal_space_delete', row: { readonly id: string }): Promise<void> {
  if (row.id.startsWith(DEMO_PREFIX) || !(await isPersonalSyncOn())) return;
  // Every edit or removal is a change of its own; the rest happens once per row.
  await queueOutbox(db, entityType, row.id, row, entityType === 'personal_entry_update' || entityType === 'personal_entry_delete' ? Date.now() : 0);
}

/** Forgets that personal sync was on: nothing personal stays queued, and a later start downloads from the beginning. */
export async function clearPersonalSync(): Promise<void> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    await db.runAsync(`DELETE FROM sync_outbox WHERE entity_type LIKE 'personal_%'`);
    await db.runAsync(
      `DELETE FROM local_app_settings WHERE key IN ('personal_sync_user', 'pull_cursor_personal_spaces_v2', 'pull_cursor_personal_entries_v2')`
    );
  });
}

/** Updates one local row, bumps its version, and queues the change against the version it had. */
export async function updateWithOutbox(
  table: 'local_groups' | 'local_group_members' | 'local_friends',
  entityType: 'group_update' | 'group_member_update' | 'friend_update',
  id: string,
  setSql: string,
  params: SQLite.SQLiteBindValue[],
  payload: Record<string, unknown>
): Promise<void> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    const row = await db.getFirstAsync<{ version: number }>(`SELECT version FROM ${table} WHERE id = ?`, [id]);
    if (!row) return;
    await db.runAsync(`UPDATE ${table} SET ${setSql}, version = version + 1 WHERE id = ?`, [...params, id]);
    await queueOutbox(db, entityType, id, payload, row.version);
  });
}

/**
 * Queues every local group, member and friend once per account, for data made before uploads existed.
 * Safe to repeat: queue ids are deterministic.
 */
export async function backfillOutboxForAccount(userId: string): Promise<void> {
  const db = await getLocalDb();
  const flag = `backfill_done_${userId}`;
  const done = await db.getFirstAsync(`SELECT 1 FROM local_app_settings WHERE key = ?`, [flag]);
  if (done) return;
  const [groups, members, friends] = await Promise.all([
    listLocalGroups(),
    db.getAllAsync<{
      id: string;
      group_id: string;
      user_id: string | null;
      display_name: string;
      role: 'owner' | 'member';
      left_at_ms: number | null;
      joined_at_ms: number;
    }>(`SELECT * FROM local_group_members`),
    listLocalFriends(),
  ]);
  // An import waits as one upload; queueing its rows again would let a part of it through alone.
  const inBatch = new Set((await listAllOutbox()).filter((q) => q.entityType === 'import_batch').flatMap((q) => importBatchKeys(q.payload)));
  await inTransaction(db, async () => {
    for (const g of groups) if (!inBatch.has(`group:${g.id}`)) await queueOutbox(db, 'group', g.id, g);
    for (const m of members) {
      if (inBatch.has(`group_member:${m.id}`)) continue;
      const member: LocalGroupMember = {
        id: m.id,
        groupId: m.group_id,
        userId: m.user_id,
        displayName: m.display_name,
        role: m.role,
        leftAtMs: m.left_at_ms,
        joinedAtMs: m.joined_at_ms,
      };
      await queueOutbox(db, 'group_member', m.id, member);
    }
    // A row that names this account as the friend belongs to the other person, and is on the server already.
    for (const f of friends) if (f.friendUserId !== userId && !inBatch.has(`friend:${f.id}`)) await queueOutbox(db, 'friend', f.id, f);
    await db.runAsync(`INSERT OR REPLACE INTO local_app_settings (key, value_json) VALUES (?, 'true')`, [flag]);
  });
}

/** Explains why an item waits, without changing its status or attempts. */
export async function setOutboxNote(id: string, note: string | null): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE sync_outbox SET last_error = ? WHERE id = ?`, [note, id]);
}

/** Puts a conflicting edit back in the queue against the server's current version ("Keep mine"). */
export async function requeueOutboxItem(id: string, expectedVersion: number): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `UPDATE sync_outbox SET status = 'PENDING', expected_version = ?, last_error = NULL, updated_at_ms = ? WHERE id = ?`,
    [expectedVersion, Date.now(), id]
  );
}

/** "Try again" on a failed upload: back to PENDING with a fresh set of tries. */
export async function retryOutboxItem(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE sync_outbox SET status = 'PENDING', rejections = 0, updated_at_ms = ? WHERE id = ? AND status = 'FAILED'`, [
    Date.now(),
    id,
  ]);
}

/** Drops a conflicting edit ("Use theirs"); the next download brings the other version. */
export async function dropOutboxItem(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`DELETE FROM sync_outbox WHERE id = ? AND status = 'CONFLICT' AND entity_type LIKE '%_update'`, [id]);
}

/** Uploaded rows are only needed to recognise a repeat; after 30 days they just slow the queue down. */
export async function pruneSyncedOutbox(nowMs = Date.now()): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`DELETE FROM sync_outbox WHERE status = 'SYNCED' AND updated_at_ms < ?`, [nowMs - 30 * 86_400_000]);
}
