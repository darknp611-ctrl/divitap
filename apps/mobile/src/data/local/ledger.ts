import { enqueueOutbox, type LedgerEntry, type OutboxMutation } from '@divitap/core';
import { getLocalDb } from './schema';

export async function appendLocalLedgerEntry(entry: LedgerEntry): Promise<void> {
  const db = await getLocalDb();
  const outboxItem: OutboxMutation<LedgerEntry> = {
    id: `outbox-${entry.id}`,
    idempotencyKey: entry.idempotencyKey,
    entityType: 'ledger_entry',
    entityId: entry.id,
    expectedVersion: Math.max(0, entry.version - 1),
    payload: entry,
    status: 'PENDING',
    attempts: 0,
    lastError: null,
    createdAtMs: entry.createdAtMs,
    updatedAtMs: entry.createdAtMs,
  };

  await db.withTransactionAsync(async () => {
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

    const existingRows = await db.getAllAsync<{
      id: string;
      idempotency_key: string;
      entity_type: OutboxMutation['entityType'];
      entity_id: string;
      expected_version: number;
      payload_json: string;
      status: OutboxMutation['status'];
      attempts: number;
      last_error: string | null;
      created_at_ms: number;
      updated_at_ms: number;
    }>(`SELECT * FROM sync_outbox`);

    const existingQueue: OutboxMutation<LedgerEntry>[] = existingRows.map((r) => ({
      id: r.id,
      idempotencyKey: r.idempotency_key,
      entityType: r.entity_type,
      entityId: r.entity_id,
      expectedVersion: r.expected_version,
      payload: JSON.parse(r.payload_json) as LedgerEntry,
      status: r.status,
      attempts: r.attempts,
      lastError: r.last_error,
      createdAtMs: r.created_at_ms,
      updatedAtMs: r.updated_at_ms,
    }));

    const nextQueue = enqueueOutbox(existingQueue, outboxItem);
    if (nextQueue.length > existingQueue.length) {
      await db.runAsync(
        `INSERT INTO sync_outbox (
          id, idempotency_key, entity_type, entity_id, expected_version,
          payload_json, status, attempts, last_error, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          outboxItem.id,
          outboxItem.idempotencyKey,
          outboxItem.entityType,
          outboxItem.entityId,
          outboxItem.expectedVersion,
          JSON.stringify(outboxItem.payload),
          outboxItem.status,
          outboxItem.attempts,
          outboxItem.lastError ?? null,
          outboxItem.createdAtMs,
          outboxItem.updatedAtMs,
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
