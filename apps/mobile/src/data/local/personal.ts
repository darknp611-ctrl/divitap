import type { SQLiteDatabase } from 'expo-sqlite';
import { asRecurringRule, detectDeviceDefaultCurrency, dueAfter, generateDueRecurringInstances, type PersonalRecurring, type RecurrenceFrequency, type SpaceKind } from '@divitap/core';
import { createUuidV4, currentMonthKey } from '../../utils/formatting';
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
      await db.runAsync(`UPDATE local_personal_recurring SET space_id = ? WHERE space_id = ?`, [r.id, d.id]);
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

/**
 * Removes a profile with its entries, budgets and recurring payments. Payments that were captured into it stay
 * marked as filed, so they do not come back asking for a profile.
 */
export async function deleteLocalPersonalSpace(spaceId: string): Promise<void> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    for (const prefix of ['personal-capture-', 'capture-route-']) {
      await db.runAsync(
        `INSERT OR IGNORE INTO local_capture_routes (capture_id, space_id, routed_at_ms)
         SELECT substr(idempotency_key, ?), space_id, ? FROM local_personal_entries WHERE space_id = ? AND idempotency_key LIKE ?`,
        [prefix.length + 1, Date.now(), spaceId, `${prefix}%`]
      );
    }
    await db.runAsync(
      `DELETE FROM sync_outbox WHERE entity_type LIKE 'personal_%' AND (entity_id = ? OR entity_id IN (SELECT id FROM local_personal_entries WHERE space_id = ?))`,
      [spaceId, spaceId]
    );
    await db.runAsync(`DELETE FROM local_personal_entries WHERE space_id = ?`, [spaceId]);
    await db.runAsync(`DELETE FROM local_budgets WHERE space_id = ?`, [spaceId]);
    await db.runAsync(`DELETE FROM local_personal_recurring WHERE space_id = ?`, [spaceId]);
    await db.runAsync(`DELETE FROM local_personal_spaces WHERE id = ?`, [spaceId]);
    await queuePersonal(db, 'personal_space_delete', { id: spaceId });
  });
}

/** Adds an entry; `repeat` also makes it a recurring one. */
export async function appendLocalPersonalEntry(entry: PersonalEntryRecord, repeat: RecurrenceFrequency | null = null): Promise<void> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    if (!(await insertEntry(db, entry))) return;
    await queuePersonal(db, 'personal_entry', entry);
    if (repeat) await insertRecurring(db, entry, repeat);
  });
}

type Writer = Pick<SQLiteDatabase, 'runAsync'>;

async function insertRecurring(db: Writer, entry: PersonalEntryRecord, frequency: RecurrenceFrequency): Promise<void> {
  await db.runAsync(
    `INSERT INTO local_personal_recurring (id, space_id, source_entry_id, kind, category, merchant, amount_minor, currency, frequency, next_due_ms, anchor_day)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      createUuidV4(),
      entry.spaceId,
      entry.id,
      entry.kind === 'income' ? 'income' : 'expense',
      entry.category,
      entry.merchant,
      entry.amountMinor,
      entry.currency,
      frequency,
      dueAfter(entry.createdAtMs, frequency, Date.now()),
      new Date(entry.createdAtMs).getUTCDate(),
    ]
  );
}

/**
 * Changes an entry's name, its amount, whether someone pays it back and whether it repeats. `rule` is the recurring payment it belongs to now;
 * the ones still to come take the new name and amount, the ones already recorded stay as they are.
 */
export async function updateLocalPersonalEntry(
  entry: PersonalEntryRecord,
  repeat: RecurrenceFrequency | null,
  rule: PersonalRecurring | null
): Promise<void> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    await db.runAsync(`UPDATE local_personal_entries SET merchant = ?, amount_minor = ?, is_reimbursable = ?, reimbursement_status = ? WHERE id = ?`, [entry.merchant, entry.amountMinor, entry.isReimbursable ? 1 : 0, entry.reimbursementStatus, entry.id]);
    // Only the newest correction uploads: an older one retried later would undo it.
    await db.runAsync(`DELETE FROM sync_outbox WHERE entity_type = 'personal_entry_update' AND entity_id = ?`, [entry.id]);
    await queuePersonal(db, 'personal_entry_update', entry);
    if (rule && repeat) {
      const changed = rule.frequency !== repeat;
      await db.runAsync(`UPDATE local_personal_recurring SET merchant = ?, amount_minor = ?, frequency = ?, next_due_ms = ?, anchor_day = ? WHERE id = ?`, [
        entry.merchant,
        entry.amountMinor,
        repeat,
        changed ? dueAfter(entry.createdAtMs, repeat, Date.now()) : rule.nextDueMs,
        changed ? new Date(entry.createdAtMs).getUTCDate() : rule.anchorDay,
        rule.id,
      ]);
      return;
    }
    if (rule) await db.runAsync(`DELETE FROM local_personal_recurring WHERE id = ?`, [rule.id]);
    if (repeat) await insertRecurring(db, entry, repeat);
  });
}

export async function listLocalPersonalRecurring(): Promise<PersonalRecurring[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string; space_id: string; source_entry_id: string; kind: string; category: string; merchant: string;
    amount_minor: number; currency: string; frequency: RecurrenceFrequency; next_due_ms: number; anchor_day: number;
  }>(`SELECT * FROM local_personal_recurring ORDER BY next_due_ms ASC`);
  return rows.map((r) => ({
    id: r.id,
    spaceId: r.space_id,
    sourceEntryId: r.source_entry_id,
    kind: r.kind === 'income' ? 'income' : 'expense',
    category: r.category,
    merchant: r.merchant,
    amountMinor: r.amount_minor,
    currency: r.currency,
    frequency: r.frequency,
    nextDueMs: r.next_due_ms,
    anchorDay: r.anchor_day,
  }));
}

/** Records every recurring payment that has come due. Each date is recorded once, however often this runs. */
export async function runDuePersonalRecurring(nowMs = Date.now()): Promise<void> {
  const rules = await listLocalPersonalRecurring();
  const { dueInstances, updatedRules } = generateDueRecurringInstances(rules.map(asRecurringRule), nowMs);
  for (const due of dueInstances) {
    const rule = rules.find((r) => r.id === due.ruleId);
    if (!rule) continue;
    await appendLocalPersonalEntry({
      id: createUuidV4(),
      idempotencyKey: due.idempotencyKey,
      spaceId: rule.spaceId,
      amountMinor: rule.amountMinor,
      currency: rule.currency,
      category: rule.category,
      merchant: rule.merchant,
      monthKey: currentMonthKey(due.dueAtMs),
      isReimbursable: false,
      reimbursementStatus: 'none',
      isMonthClosing: false,
      createdAtMs: due.dueAtMs,
      kind: rule.kind,
    });
  }
  const db = await getLocalDb();
  for (const r of updatedRules) await db.runAsync(`UPDATE local_personal_recurring SET next_due_ms = ? WHERE id = ?`, [r.nextDueMs, r.id]);
}

/** Adds one entry; false when its idempotency key is already here. */
async function insertEntry(db: Writer, entry: PersonalEntryRecord): Promise<boolean> {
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

/** Profiles deleted, or entries (by key) taken back, here; the server may still hand them out until that is uploaded. */
async function removedHere(entityType: 'personal_space_delete' | 'personal_entry_delete'): Promise<Set<string>> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ entity_id: string }>(
    `SELECT entity_id FROM sync_outbox WHERE entity_type = ? AND (entity_type = 'personal_space_delete' OR status <> 'SYNCED')`,
    [entityType]
  );
  return new Set(rows.map((r) => r.entity_id));
}

/** Adds downloaded profiles. One already here is never changed. */
export async function applyPulledPersonalSpaces(spaces: readonly LocalPersonalSpace[]): Promise<void> {
  const db = await getLocalDb();
  const deleted = await removedHere('personal_space_delete');
  await inTransaction(db, async () => {
    for (const s of spaces) {
      if (deleted.has(s.id)) continue;
      await db.runAsync(
        `INSERT OR IGNORE INTO local_personal_spaces (id, owner_user_id, name, currency, created_at_ms, kind) VALUES (?, ?, ?, ?, ?, ?)`,
        [s.id, s.ownerUserId, s.name, s.currency, s.createdAtMs, s.kind ?? 'standard']
      );
    }
  });
}

/** Adds downloaded entries and brings over what was changed in one. An entry whose profile was folded into the default one goes there. */
export async function applyPulledPersonalEntries(entries: readonly PersonalEntryRecord[], defaultSpaceId: string): Promise<void> {
  const known = new Set((await listLocalPersonalSpaces()).map((s) => s.id));
  const deleted = await removedHere('personal_space_delete');
  const takenBack = await removedHere('personal_entry_delete');
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    for (const e of entries) {
      if (deleted.has(e.spaceId) || takenBack.has(e.idempotencyKey)) continue;
      if (await insertEntry(db, known.has(e.spaceId) ? e : { ...e, spaceId: defaultSpaceId })) continue;
      // A change made here that is still waiting to upload is newer than what was downloaded.
      await db.runAsync(
        `UPDATE local_personal_entries SET merchant = ?, amount_minor = ?, is_reimbursable = ?, reimbursement_status = ? WHERE idempotency_key = ?
         AND id NOT IN (SELECT entity_id FROM sync_outbox WHERE entity_type = 'personal_entry_update' AND status <> 'SYNCED')`,
        [e.merchant, e.amountMinor, e.isReimbursable ? 1 : 0, e.reimbursementStatus, e.idempotencyKey]
      );
    }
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
  entry: PersonalEntryRecord,
  repeat: RecurrenceFrequency | null = null
): Promise<void> {
  const db = await getLocalDb();
  await appendLocalPersonalEntry(entry, repeat);
  await db.runAsync(
    `INSERT OR REPLACE INTO local_capture_routes (capture_id, space_id, routed_at_ms) VALUES (?, ?, ?)`,
    [captureId, spaceId, Date.now()]
  );
}

/** Takes a capture back out of its profile, so it can be filed again. Does nothing when it was not filed. */
export async function unrouteLocalCapture(captureId: string): Promise<void> {
  const db = await getLocalDb();
  const key = `capture-route-${captureId}`;
  await inTransaction(db, async () => {
    await db.runAsync(`DELETE FROM local_capture_routes WHERE capture_id = ?`, [captureId]);
    const row = await db.getFirstAsync<{ id: string }>(`SELECT id FROM local_personal_entries WHERE idempotency_key = ?`, [key]);
    if (!row) return;
    await db.runAsync(`DELETE FROM sync_outbox WHERE entity_type IN ('personal_entry', 'personal_entry_update') AND entity_id = ?`, [row.id]);
    await db.runAsync(`DELETE FROM local_personal_recurring WHERE source_entry_id = ?`, [row.id]);
    await db.runAsync(`DELETE FROM local_personal_entries WHERE id = ?`, [row.id]);
    // Even if it never left: an upload may be on its way right now.
    await queuePersonal(db, 'personal_entry_delete', { id: key });
  });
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
