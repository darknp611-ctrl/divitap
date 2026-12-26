import { type CaptureRecord, type ParsedCapture, type UserDecision } from '@divitap/core';
import { createUuidV4 } from '../../utils/formatting';
import { getLocalDb, inTransaction } from './schema';

export async function listLocalSupplementalCaptures(): Promise<CaptureRecord[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    fingerprint: string;
    source_package: string;
    amount_minor: number;
    currency: string;
    merchant: string;
    card_last4: string | null;
    status: CaptureRecord['status'];
    decision: UserDecision;
    linked_capture_id: string | null;
    confidence: number;
    created_at_ms: number;
    updated_at_ms: number;
  }>(`SELECT * FROM local_capture_inbox ORDER BY created_at_ms DESC`);
  return rows.map((r) => ({
    id: r.id,
    fingerprint: r.fingerprint,
    sourcePackage: r.source_package,
    amountMinor: r.amount_minor,
    currency: r.currency,
    merchant: r.merchant,
    cardLast4: r.card_last4,
    status: r.status,
    decision: r.decision,
    linkedCaptureId: r.linked_capture_id,
    confidence: r.confidence,
    createdAtMs: r.created_at_ms,
    updatedAtMs: r.updated_at_ms,
  }));
}

export async function upsertLocalSupplementalCapture(parsed: ParsedCapture): Promise<CaptureRecord> {
  const db = await getLocalDb();
  const existing = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM local_capture_inbox WHERE fingerprint = ? LIMIT 1`,
    [parsed.fingerprint]
  );
  if (existing.length > 0) {
    await db.runAsync(
      `UPDATE local_capture_inbox SET status = ?, updated_at_ms = ? WHERE id = ?`,
      [parsed.status, parsed.timestampMs, existing[0].id]
    );
  } else {
    await db.runAsync(
      `INSERT INTO local_capture_inbox (
        id, fingerprint, source_package, amount_minor, currency, merchant, card_last4,
        status, decision, linked_capture_id, confidence, created_at_ms, updated_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UNREVIEWED', NULL, ?, ?, ?)`,
      [
        createUuidV4(),
        parsed.fingerprint,
        parsed.sourcePackage,
        parsed.amountMinor,
        parsed.currency,
        parsed.merchant,
        parsed.cardLast4,
        parsed.status,
        parsed.confidence,
        parsed.timestampMs,
        parsed.timestampMs,
      ]
    );
  }
  const all = await listLocalSupplementalCaptures();
  return all.find((c) => c.fingerprint === parsed.fingerprint) ?? all[0];
}

export async function updateLocalSupplementalCaptureDecision(
  captureId: string,
  decision: UserDecision
): Promise<boolean> {
  const db = await getLocalDb();
  const res = await db.runAsync(
    `UPDATE local_capture_inbox SET decision = ?, updated_at_ms = ? WHERE id = ?`,
    [decision, Date.now(), captureId]
  );
  return res.changes > 0;
}

/** Permanently removes ignored captures held in the local inbox. Rows that are not ignored are never touched. */
export async function deleteLocalSupplementalIgnored(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const db = await getLocalDb();
  let removed = 0;
  await inTransaction(db, async () => {
    for (const id of ids) {
      const res = await db.runAsync(`DELETE FROM local_capture_inbox WHERE id = ? AND decision = 'IGNORED'`, [id]);
      removed += res.changes;
    }
  });
  return removed;
}
