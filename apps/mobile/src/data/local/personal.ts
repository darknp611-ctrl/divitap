import { detectDeviceDefaultCurrency } from '@divitap/core';
import { createUuidV4 } from '../../utils/formatting';
import { placeholderOwnedBy } from './outbox';
import { getLocalDb } from './schema';
import { type LocalPersonalSpace, type PersonalEntryRecord } from './types';

export async function getOrCreateDefaultPersonalSpace(
  ownerUserId: string,
  defaultCurrency: string = detectDeviceDefaultCurrency()
): Promise<LocalPersonalSpace> {
  const db = await getLocalDb();
  const existing = await db.getAllAsync<{
    id: string;
    owner_user_id: string;
    name: string;
    currency: string;
    created_at_ms: number;
  }>(
    `SELECT * FROM local_personal_spaces WHERE owner_user_id IN (?, ?) ORDER BY created_at_ms ASC LIMIT 1`,
    [ownerUserId, await placeholderOwnedBy(ownerUserId)]
  );

  if (existing.length > 0) {
    const r = existing[0];
    return {
      id: r.id,
      ownerUserId: r.owner_user_id,
      name: r.name,
      currency: r.currency,
      createdAtMs: r.created_at_ms,
    };
  }

  const space: LocalPersonalSpace = {
    id: createUuidV4(),
    ownerUserId,
    name: 'Personal Budget',
    currency: defaultCurrency,
    createdAtMs: Date.now(),
  };
  await db.runAsync(
    `INSERT INTO local_personal_spaces (id, owner_user_id, name, currency, created_at_ms) VALUES (?, ?, ?, ?, ?)`,
    [space.id, space.ownerUserId, space.name, space.currency, space.createdAtMs]
  );
  return space;
}

export async function listLocalPersonalSpaces(): Promise<LocalPersonalSpace[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    owner_user_id: string;
    name: string;
    currency: string;
    created_at_ms: number;
  }>(`SELECT * FROM local_personal_spaces ORDER BY created_at_ms ASC`);
  return rows.map((r) => ({
    id: r.id,
    ownerUserId: r.owner_user_id,
    name: r.name,
    currency: r.currency,
    createdAtMs: r.created_at_ms,
  }));
}

export async function createLocalPersonalSpace(
  ownerUserId: string,
  name: string,
  currency: string
): Promise<LocalPersonalSpace> {
  const db = await getLocalDb();
  const space: LocalPersonalSpace = {
    id: createUuidV4(),
    ownerUserId,
    name: name.trim(),
    currency: currency.toUpperCase(),
    createdAtMs: Date.now(),
  };
  await db.runAsync(
    `INSERT INTO local_personal_spaces (id, owner_user_id, name, currency, created_at_ms) VALUES (?, ?, ?, ?, ?)`,
    [space.id, space.ownerUserId, space.name, space.currency, space.createdAtMs]
  );
  return space;
}

export async function appendLocalPersonalEntry(entry: PersonalEntryRecord): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT OR IGNORE INTO local_personal_entries (
      id, idempotency_key, space_id, amount_minor, currency, category,
      merchant, month_key, is_reimbursable, reimbursement_status, is_month_closing, created_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.id,
      entry.idempotencyKey,
      entry.spaceId,
      entry.amountMinor,
      entry.currency,
      entry.category,
      entry.merchant,
      entry.monthKey,
      entry.isReimbursable ? 1 : 0,
      entry.reimbursementStatus,
      entry.isMonthClosing ? 1 : 0,
      entry.createdAtMs,
    ]
  );
}

export async function listLocalPersonalEntries(spaceId?: string): Promise<PersonalEntryRecord[]> {
  const db = await getLocalDb();
  const rows = spaceId
    ? await db.getAllAsync<{
        id: string;
        idempotency_key: string;
        space_id: string;
        amount_minor: number;
        currency: string;
        category: string;
        merchant: string;
        month_key: string;
        is_reimbursable: number;
        reimbursement_status: PersonalEntryRecord['reimbursementStatus'];
        is_month_closing: number;
        created_at_ms: number;
      }>(`SELECT * FROM local_personal_entries WHERE space_id = ? ORDER BY created_at_ms DESC`, [
        spaceId,
      ])
    : await db.getAllAsync<{
        id: string;
        idempotency_key: string;
        space_id: string;
        amount_minor: number;
        currency: string;
        category: string;
        merchant: string;
        month_key: string;
        is_reimbursable: number;
        reimbursement_status: PersonalEntryRecord['reimbursementStatus'];
        is_month_closing: number;
        created_at_ms: number;
      }>(`SELECT * FROM local_personal_entries ORDER BY created_at_ms DESC`);

  return rows.map((r) => ({
    id: r.id,
    idempotencyKey: r.idempotency_key,
    spaceId: r.space_id,
    amountMinor: r.amount_minor,
    currency: r.currency,
    category: r.category,
    merchant: r.merchant,
    monthKey: r.month_key,
    isReimbursable: r.is_reimbursable === 1,
    reimbursementStatus: r.reimbursement_status,
    isMonthClosing: r.is_month_closing === 1,
    createdAtMs: r.created_at_ms,
  }));
}

export async function updatePersonalReimbursementStatus(
  entryId: string,
  status: PersonalEntryRecord['reimbursementStatus']
): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE local_personal_entries SET reimbursement_status = ? WHERE id = ?`, [
    status,
    entryId,
  ]);
}
