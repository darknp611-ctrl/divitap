import { LOCAL_PLACEHOLDER_USER_ID, outboxIdsToRetryAfterLinking, type IdentityAlias } from '@divitap/core';
import { listAllOutbox } from './outbox';
import { getLocalDb, inTransaction } from './schema';

/** Which account the placeholder user id on this phone belongs to, or null before the first sign-in. */
export async function getLocalIdentity(): Promise<IdentityAlias | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ local_id: string; user_id: string }>(
    `SELECT local_id, user_id FROM local_identity WHERE local_id = ?`,
    [LOCAL_PLACEHOLDER_USER_ID]
  );
  return row ? { localId: row.local_id, userId: row.user_id } : null;
}

/**
 * Records, once, that this phone's placeholder data belongs to userId. Never re-points an existing alias.
 * Outbox items rejected only for carrying the placeholder id go back to PENDING for one retry.
 */
export async function linkLocalIdentity(userId: string): Promise<IdentityAlias> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    const result = await db.runAsync(
      `INSERT OR IGNORE INTO local_identity (local_id, user_id) VALUES (?, ?)`,
      [LOCAL_PLACEHOLDER_USER_ID, userId]
    );
    if (result.changes === 0) return;
    for (const id of outboxIdsToRetryAfterLinking(await listAllOutbox())) {
      await db.runAsync(
        `UPDATE sync_outbox SET status = 'PENDING', last_error = NULL, updated_at_ms = ? WHERE id = ?`,
        [Date.now(), id]
      );
    }
  });
  return (await getLocalIdentity()) ?? { localId: LOCAL_PLACEHOLDER_USER_ID, userId };
}
