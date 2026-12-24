import type { SQLiteDatabase } from 'expo-sqlite';
import { detectDeviceDefaultCurrency, type SpaceKind } from '@divitap/core';
import { createUuidV4 } from '../../utils/formatting';
import { placeholderOwnedBy, queuePersonal } from './outbox';
import { getLocalDb, inTransaction } from './schema';
import { type LocalPersonalSpace, type PendingPaymentRecord, type PersonalEntryRecord } from './types';

const DEFAULT_SPACE_NAME = 'Personal Budget';
let defaultSpaceQueue: Promise<unknown> = Promise.resolve();

/**
 * Finds or creates the default personal space. Calls run one after another: two refreshes racing at start-up
 * used to both find nothing and both insert, leaving two identical "Personal Budget" spaces.
 */
export function getOrCreateDefaultPersonalSpace(
  ownerUserId: string,
  defaultCurrency: string = detectDeviceDefaultCurrency()
): Promise<LocalPersonalSpace> {
  const run = defaultSpaceQueue.then(() => findOrCreateDefaultSpace(ownerUserId, defaultCurrency));
  defaultSpaceQueue = run.catch(() => undefined);
  return run;
}

async function findOrCreateDefaultSpace(
  ownerUserId: string,
  defaultCurrency: string
): Promise<LocalPersonalSpace> {
  const db = await getLocalDb();
  const existing = await db.getAllAsync<{
    id: string;
    owner_user_id: string;
    name: string;
    currency: string;
    created_at_ms: number;
    kind: string;
  }>(
    `SELECT * FROM local_personal_spaces WHERE owner_user_id IN (?, ?) ORDER BY created_at_ms ASC, id ASC`,
    [ownerUserId, await placeholderOwnedBy(ownerUserId)]
  );

  if (existing.length > 0) {
    const r = existing[0];
    // Fold earlier duplicates of the default space into the first one: move their entries and budgets, then drop the empty copies.
    const dupes = existing.slice(1).filter((d) => d.name === DEFAULT_SPACE_NAME && d.name === r.name && d.currency === r.currency);
    for (const d of dupes) {
      await db.runAsync(`UPDATE local_personal_entries SET space_id = ? WHERE space_id = ?`, [r.id, d.id]);
      await db.runAsync(`UPDATE local_budgets SET space_id = ? WHERE space_id = ?`, [r.id, d.id]);
      await db.runAsync(`DELETE FROM local_personal_spaces WHERE id = ?`, [d.id]);
    }
    return {
      id: r.id,
      ownerUserId: r.owner_user_id,
      name: r.name,
      currency: r.currency,
      createdAtMs: r.created_at_ms,
      kind: r.kind === 'debt' ? 'debt' : 'standard',
    };
  }

  const space: LocalPersonalSpace = {
    id: createUuidV4(),
    ownerUserId,
    name: DEFAULT_SPACE_NAME,
    currency: defaultCurrency,
    createdAtMs: Date.now(),
  };
  await db.runAsync(
    `INSERT INTO local_personal_spaces (id, owner_user_id, name, currency, created_at_ms) VALUES (?, ?, ?, ?, ?)`,
    [space.id, space.ownerUserId, space.name, space.currency, space.createdAtMs]
  );
  await queuePersonal(db, 'personal_space', space);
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
    kind: string;
  }>(`SELECT * FROM local_personal_spaces ORDER BY created_at_ms ASC`);
  return rows.map((r) => ({
    id: r.id,
    ownerUserId: r.owner_user_id,
    name: r.name,
    currency: r.currency,
    createdAtMs: r.created_at_ms,
    kind: r.kind === 'debt' ? 'debt' : 'standard',
  }));
}

export async function createLocalPersonalSpace(
  ownerUserId: string,
  name: string,
  currency: string,
  kind: SpaceKind = 'standard'
): Promise<LocalPersonalSpace> {
  const db = await getLocalDb();
  const space: LocalPersonalSpace = {
    id: createUuidV4(),
    ownerUserId,
    name: name.trim(),
    currency: currency.toUpperCase(),
    createdAtMs: Date.now(),
    kind,
  };
  await inTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO local_personal_spaces (id, owner_user_id, name, currency, created_at_ms, kind) VALUES (?, ?, ?, ?, ?, ?)`,
      [space.id, space.ownerUserId, space.name, space.currency, space.createdAtMs, space.kind ?? 'standard']
    );
    await queuePersonal(db, 'personal_space', space);
  });
  return space;
}

export async function appendLocalPersonalEntry(entry: PersonalEntryRecord): Promise<void> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    if (await insertEntry(db, entry)) await queuePersonal(db, 'personal_entry', entry);
  });
}

/** Adds one entry; false when its idempotency key is already here. */
async function insertEntry(db: Pick<SQLiteDatabase, 'runAsync'>, entry: PersonalEntryRecord): Promise<boolean> {
  const res = await db.runAsync(
    `INSERT OR IGNORE INTO local_personal_entries (
      id, idempotency_key, space_id, amount_minor, currency, category,
      merchant, month_key, is_reimbursable, reimbursement_status, is_month_closing, created_at_ms, kind, paid_from
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      entry.kind === 'income' ? 'income' : 'expense',
      entry.paidFrom ?? null,
    ]
  );
  return res.changes > 0;
}

/** Adds downloaded profiles. One already here is never changed. */
export async function applyPulledPersonalSpaces(spaces: readonly LocalPersonalSpace[]): Promise<void> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    for (const s of spaces) {
      await db.runAsync(
        `INSERT OR IGNORE INTO local_personal_spaces (id, owner_user_id, name, currency, created_at_ms, kind) VALUES (?, ?, ?, ?, ?, ?)`,
        [s.id, s.ownerUserId, s.name, s.currency, s.createdAtMs, s.kind ?? 'standard']
      );
    }
  });
}

/** Adds downloaded entries. An entry whose profile was folded into the default one goes there. */
export async function applyPulledPersonalEntries(entries: readonly PersonalEntryRecord[], defaultSpaceId: string): Promise<void> {
  const known = new Set((await listLocalPersonalSpaces()).map((s) => s.id));
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    for (const e of entries) await insertEntry(db, known.has(e.spaceId) ? e : { ...e, spaceId: defaultSpaceId });
  });
}

/** Queues every profile and entry on this phone, once personal sync has been turned on. Repeats are ignored. */
export async function queueAllPersonal(): Promise<void> {
  const [spaces, entries] = await Promise.all([listLocalPersonalSpaces(), listLocalPersonalEntries()]);
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    for (const s of spaces) await queuePersonal(db, 'personal_space', s);
    for (const e of entries) await queuePersonal(db, 'personal_entry', e);
  });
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
        kind: string;
        paid_from: string | null;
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
        kind: string;
        paid_from: string | null;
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
    kind: r.kind === 'income' ? 'income' : 'expense',
    ...(r.paid_from ? { paidFrom: r.paid_from } : {}),
  }));
}

/** Files a confirmed capture into a profile: appends the personal entry (idempotent) and remembers the route. */
export async function routeLocalCapture(
  captureId: string,
  spaceId: string,
  entry: PersonalEntryRecord
): Promise<void> {
  const db = await getLocalDb();
  await appendLocalPersonalEntry(entry);
  await db.runAsync(
    `INSERT OR REPLACE INTO local_capture_routes (capture_id, space_id, routed_at_ms) VALUES (?, ?, ?)`,
    [captureId, spaceId, Date.now()]
  );
}

export async function listRoutedCaptureIds(): Promise<string[]> {
  const db = await getLocalDb();
  // Earlier versions saved the entry without its route, so those payments asked for a profile a second time.
  const rows = await db.getAllAsync<{ capture_id: string }>(
    `SELECT capture_id FROM local_capture_routes
     UNION SELECT substr(idempotency_key, 18) FROM local_personal_entries WHERE idempotency_key LIKE 'personal-capture-%'
     UNION SELECT substr(idempotency_key, 15) FROM local_personal_entries WHERE idempotency_key LIKE 'capture-route-%'`
  );
  return rows.map((r) => r.capture_id);
}

export async function addPendingPayment(p: PendingPaymentRecord): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT OR IGNORE INTO local_pending_payments (id, amount_minor, currency, merchant, category, month_key, created_at_ms, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [p.id, p.amountMinor, p.currency, p.merchant, p.category, p.monthKey, p.createdAtMs, p.kind ?? 'expense']
  );
}

/** Payments still waiting for a profile. */
export async function listPendingPayments(): Promise<PendingPaymentRecord[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string; amount_minor: number; currency: string; merchant: string; category: string; month_key: string; created_at_ms: number; kind: string;
  }>(`SELECT * FROM local_pending_payments WHERE routed_space_id IS NULL ORDER BY created_at_ms DESC`);
  return rows.map((r) => ({
    id: r.id, amountMinor: r.amount_minor, currency: r.currency, merchant: r.merchant,
    category: r.category, monthKey: r.month_key, createdAtMs: r.created_at_ms,
    kind: r.kind === 'income' ? 'income' : 'expense',
  }));
}

/** Files a pending payment into a profile: appends the personal entry (idempotent), then marks the inbox row routed. */
export async function routePendingPayment(id: string, spaceId: string, entry: PersonalEntryRecord): Promise<void> {
  const db = await getLocalDb();
  await appendLocalPersonalEntry(entry);
  await db.runAsync(`UPDATE local_pending_payments SET routed_space_id = ?, routed_at_ms = ? WHERE id = ?`, [spaceId, Date.now(), id]);
}
