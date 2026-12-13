import { isAppLocale, localeFromDevice, type AppLocale } from '../i18n';
import * as SQLite from 'expo-sqlite';
import {
  DEFAULT_EXCHANGE_RATE_MICROS,
  DEFAULT_WALLET_ALLOWLIST,
  detectDeviceDefaultCurrency,
  enqueueOutbox,
  generateDueRecurringInstances,
  LOCAL_PLACEHOLDER_USER_ID,
  outboxIdsToRetryAfterLinking,
  resolveParticipant,
  reconcileOutboxItem,
  splitEqual,
  upsertMerchantRule,
  type BudgetRule,
  type IdentityAlias,
  type CaptureRecord,
  type LedgerEntry,
  type MerchantRule,
  type OutboxMutation,
  type ParsedCapture,
  type RecurringRule,
  type SuggestedDecision,
  type SyncTransportResult,
  type UserDecision,
  shouldTakeRemote,
} from '@divitap/core';
import { createUuidV4 } from '../utils/formatting';
import { getOrCreateDatabaseKey, secureRandomHex } from './keystore';

export interface LocalBalanceLink {
  readonly id: string;
  readonly shareToken: string;
  readonly groupId: string | null;
  readonly title: string;
  readonly currency: string;
  readonly summaryJson: string;
  readonly revokedAtMs: number | null;
  readonly createdAtMs: number;
}

export type GroupMode = 'standard' | 'household' | 'trip';

export interface LocalGroup {
  readonly id: string;
  readonly name: string;
  readonly createdBy: string;
  readonly groupMode: GroupMode;
  readonly tripCurrency: string | null;
  readonly archivedAt: number | null;
  readonly createdAtMs: number;
}

export interface LocalGroupMember {
  readonly id: string;
  readonly groupId: string;
  readonly userId: string | null;
  readonly displayName: string;
  readonly role: 'owner' | 'member';
  readonly leftAtMs: number | null;
  readonly joinedAtMs: number;
}

export interface LocalFriend {
  readonly id: string;
  readonly ownerUserId: string;
  readonly friendUserId: string | null;
  readonly displayName: string;
  readonly placeholderEmail: string | null;
  readonly claimedAtMs: number | null;
  readonly createdAtMs: number;
}

export interface LocalPersonalSpace {
  readonly id: string;
  readonly ownerUserId: string;
  readonly name: string;
  readonly currency: string;
  readonly createdAtMs: number;
}

export interface PersonalEntryRecord {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly spaceId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly category: string;
  readonly merchant: string;
  readonly monthKey: string;
  readonly isReimbursable: boolean;
  readonly reimbursementStatus: 'none' | 'awaiting_payment' | 'reimbursed';
  readonly isMonthClosing: boolean;
  readonly createdAtMs: number;
}

export interface LocalConsentRecord {
  readonly id: string;
  readonly userId: string;
  readonly consentType: string;
  readonly granted: boolean;
  readonly recordedAtMs: number;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function initSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS local_groups (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      created_by TEXT NOT NULL,
      group_mode TEXT NOT NULL DEFAULT 'standard',
      trip_currency TEXT,
      archived_at INTEGER,
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_group_members (
      id TEXT PRIMARY KEY NOT NULL,
      group_id TEXT NOT NULL,
      user_id TEXT,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      left_at_ms INTEGER,
      joined_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_friends (
      id TEXT PRIMARY KEY NOT NULL,
      owner_user_id TEXT NOT NULL,
      friend_user_id TEXT,
      display_name TEXT NOT NULL,
      placeholder_email TEXT,
      claimed_at_ms INTEGER,
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_ledger_entries (
      id TEXT PRIMARY KEY NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      target_entry_id TEXT,
      group_id TEXT,
      friend_link_id TEXT,
      created_by TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      exchange_rate_micros INTEGER NOT NULL,
      split_type TEXT,
      payers_json TEXT NOT NULL,
      splits_json TEXT NOT NULL,
      description TEXT NOT NULL,
      version INTEGER NOT NULL,
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_personal_spaces (
      id TEXT PRIMARY KEY NOT NULL,
      owner_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      currency TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_personal_entries (
      id TEXT PRIMARY KEY NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      space_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      category TEXT NOT NULL,
      merchant TEXT NOT NULL,
      month_key TEXT NOT NULL,
      is_reimbursable INTEGER NOT NULL DEFAULT 0,
      reimbursement_status TEXT NOT NULL DEFAULT 'none',
      is_month_closing INTEGER NOT NULL DEFAULT 0,
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_consent_records (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      consent_type TEXT NOT NULL,
      granted INTEGER NOT NULL,
      recorded_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_budgets (
      id TEXT PRIMARY KEY NOT NULL,
      space_id TEXT NOT NULL,
      category TEXT NOT NULL,
      limit_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      month_key TEXT
    );

    CREATE TABLE IF NOT EXISTS local_recurring_rules (
      id TEXT PRIMARY KEY NOT NULL,
      group_id TEXT,
      friend_link_id TEXT,
      description TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      split_type TEXT NOT NULL,
      payer_id TEXT NOT NULL,
      participant_ids_json TEXT NOT NULL,
      frequency TEXT NOT NULL,
      next_due_ms INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      last_generated_ms INTEGER
    );

    CREATE TABLE IF NOT EXISTS local_merchant_rules (
      id TEXT PRIMARY KEY NOT NULL,
      normalized_merchant TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      default_decision TEXT NOT NULL,
      target_group_id TEXT,
      hit_count INTEGER NOT NULL DEFAULT 1,
      updated_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_balance_links (
      id TEXT PRIMARY KEY NOT NULL,
      share_token TEXT NOT NULL UNIQUE,
      group_id TEXT,
      title TEXT NOT NULL,
      currency TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      revoked_at_ms INTEGER,
      created_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_capture_inbox (
      id TEXT PRIMARY KEY NOT NULL,
      fingerprint TEXT NOT NULL UNIQUE,
      source_package TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      merchant TEXT NOT NULL,
      card_last4 TEXT,
      status TEXT NOT NULL,
      decision TEXT NOT NULL,
      linked_capture_id TEXT,
      confidence REAL NOT NULL,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_outbox (
      id TEXT PRIMARY KEY NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      expected_version INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_identity (
      local_id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL
    );
  `);

  // Safe migrations for existing devices
  const safeAlters = [
    `ALTER TABLE local_friends ADD COLUMN claimed_at_ms INTEGER;`,
    `ALTER TABLE local_ledger_entries ADD COLUMN base_currency TEXT;`,
    `ALTER TABLE local_ledger_entries ADD COLUMN recurring_rule_id TEXT;`,
    `ALTER TABLE local_ledger_entries ADD COLUMN category TEXT;`,
    `ALTER TABLE local_groups ADD COLUMN group_mode TEXT NOT NULL DEFAULT 'standard';`,
    `ALTER TABLE local_groups ADD COLUMN trip_currency TEXT;`,
    // Server row version each local edit expects (Design 2 optimistic updates).
    `ALTER TABLE local_groups ADD COLUMN version INTEGER NOT NULL DEFAULT 1;`,
    `ALTER TABLE local_group_members ADD COLUMN version INTEGER NOT NULL DEFAULT 1;`,
    `ALTER TABLE local_friends ADD COLUMN version INTEGER NOT NULL DEFAULT 1;`,
    `ALTER TABLE local_friends ADD COLUMN removed_at_ms INTEGER;`,
  ];
  for (const sql of safeAlters) {
    try {
      await db.execAsync(sql);
    } catch {
      // Column already exists
    }
  }
}

export async function getLocalDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const key = await getOrCreateDatabaseKey();
      const db = await SQLite.openDatabaseAsync('divitap_local.db');
      await db.execAsync(`PRAGMA key = '${key}';`);
      await initSchema(db);
      return db;
    })();
  }
  return dbPromise;
}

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

export async function createLocalGroup(params: {
  name: string;
  createdBy: string;
  ownerDisplayName: string;
  extraMemberNames?: readonly string[];
  groupMode?: GroupMode;
  tripCurrency?: string | null;
}): Promise<LocalGroup> {
  const db = await getLocalDb();
  const now = Date.now();
  const group: LocalGroup = {
    id: createUuidV4(),
    name: params.name.trim(),
    createdBy: params.createdBy,
    groupMode: params.groupMode ?? 'standard',
    tripCurrency: params.tripCurrency ? params.tripCurrency.trim().toUpperCase() : null,
    archivedAt: null,
    createdAtMs: now,
  };

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO local_groups (id, name, created_by, group_mode, trip_currency, archived_at, created_at_ms)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
      [group.id, group.name, group.createdBy, group.groupMode, group.tripCurrency, group.createdAtMs]
    );
    await queueOutbox(db, 'group', group.id, group);
    const members: LocalGroupMember[] = [
      {
        id: createUuidV4(),
        groupId: group.id,
        userId: params.createdBy,
        displayName: params.ownerDisplayName,
        role: 'owner',
        leftAtMs: null,
        joinedAtMs: now,
      },
      ...(params.extraMemberNames ?? [])
        .map((n) => n.trim())
        .filter((n) => n.length > 0)
        .map((displayName) => ({
          id: createUuidV4(),
          groupId: group.id,
          userId: null,
          displayName,
          role: 'member' as const,
          leftAtMs: null,
          joinedAtMs: now,
        })),
    ];
    for (const m of members) {
      await db.runAsync(
        `INSERT INTO local_group_members (id, group_id, user_id, display_name, role, left_at_ms, joined_at_ms)
         VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        [m.id, m.groupId, m.userId, m.displayName, m.role, m.joinedAtMs]
      );
      await queueOutbox(db, 'group_member', m.id, m);
    }
  });

  return group;
}

export async function listLocalGroups(): Promise<LocalGroup[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    created_by: string;
    group_mode: GroupMode | null;
    trip_currency: string | null;
    archived_at: number | null;
    created_at_ms: number;
  }>(`SELECT * FROM local_groups ORDER BY created_at_ms DESC`);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    createdBy: r.created_by,
    groupMode: r.group_mode ?? 'standard',
    tripCurrency: r.trip_currency ?? null,
    archivedAt: r.archived_at,
    createdAtMs: r.created_at_ms,
  }));
}

export async function updateLocalGroupMode(
  groupId: string,
  groupMode: GroupMode,
  tripCurrency: string | null = null
): Promise<void> {
  const trip = tripCurrency ? tripCurrency.trim().toUpperCase() : null;
  await updateWithOutbox('local_groups', 'group_update', groupId, 'group_mode = ?, trip_currency = ?', [groupMode, trip], {
    groupMode,
    tripCurrency: trip,
  });
}

export async function archiveLocalGroup(groupId: string): Promise<void> {
  const archivedAt = Date.now();
  await updateWithOutbox('local_groups', 'group_update', groupId, 'archived_at = ?', [archivedAt], { archivedAt });
}

export async function listLocalGroupMembers(groupId?: string): Promise<LocalGroupMember[]> {
  const db = await getLocalDb();
  const rows = groupId
    ? await db.getAllAsync<{
        id: string;
        group_id: string;
        user_id: string | null;
        display_name: string;
        role: 'owner' | 'member';
        left_at_ms: number | null;
        joined_at_ms: number;
      }>(
        `SELECT * FROM local_group_members WHERE group_id = ? AND left_at_ms IS NULL ORDER BY joined_at_ms ASC`,
        [groupId]
      )
    : await db.getAllAsync<{
        id: string;
        group_id: string;
        user_id: string | null;
        display_name: string;
        role: 'owner' | 'member';
        left_at_ms: number | null;
        joined_at_ms: number;
      }>(`SELECT * FROM local_group_members WHERE left_at_ms IS NULL ORDER BY joined_at_ms ASC`);

  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    userId: r.user_id,
    displayName: r.display_name,
    role: r.role,
    leftAtMs: r.left_at_ms,
    joinedAtMs: r.joined_at_ms,
  }));
}

export async function addLocalGroupMember(
  groupId: string,
  displayName: string,
  userId: string | null = null
): Promise<LocalGroupMember> {
  const db = await getLocalDb();
  const member: LocalGroupMember = {
    id: createUuidV4(),
    groupId,
    userId,
    displayName: displayName.trim(),
    role: 'member',
    leftAtMs: null,
    joinedAtMs: Date.now(),
  };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO local_group_members (id, group_id, user_id, display_name, role, left_at_ms, joined_at_ms)
       VALUES (?, ?, ?, ?, 'member', NULL, ?)`,
      [member.id, member.groupId, member.userId, member.displayName, member.joinedAtMs]
    );
    await queueOutbox(db, 'group_member', member.id, member);
  });
  return member;
}

export async function removeLocalGroupMember(memberId: string): Promise<void> {
  const leftAtMs = Date.now();
  await updateWithOutbox('local_group_members', 'group_member_update', memberId, 'left_at_ms = ?', [leftAtMs], {
    leftAtMs,
  });
}

export async function createLocalFriend(params: {
  ownerUserId: string;
  displayName: string;
  placeholderEmail?: string | null;
}): Promise<LocalFriend> {
  const db = await getLocalDb();
  const friend: LocalFriend = {
    id: createUuidV4(),
    ownerUserId: params.ownerUserId,
    friendUserId: null,
    displayName: params.displayName.trim(),
    placeholderEmail: params.placeholderEmail?.trim() || null,
    claimedAtMs: null,
    createdAtMs: Date.now(),
  };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO local_friends (id, owner_user_id, friend_user_id, display_name, placeholder_email, claimed_at_ms, created_at_ms)
       VALUES (?, ?, NULL, ?, ?, NULL, ?)`,
      [friend.id, friend.ownerUserId, friend.displayName, friend.placeholderEmail, friend.createdAtMs]
    );
    await queueOutbox(db, 'friend', friend.id, friend);
  });
  return friend;
}

export async function listLocalFriends(): Promise<LocalFriend[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    owner_user_id: string;
    friend_user_id: string | null;
    display_name: string;
    placeholder_email: string | null;
    claimed_at_ms: number | null;
    created_at_ms: number;
  }>(`SELECT * FROM local_friends WHERE removed_at_ms IS NULL ORDER BY created_at_ms DESC`);

  return rows.map((r) => ({
    id: r.id,
    ownerUserId: r.owner_user_id,
    friendUserId: r.friend_user_id,
    displayName: r.display_name,
    placeholderEmail: r.placeholder_email,
    claimedAtMs: r.claimed_at_ms,
    createdAtMs: r.created_at_ms,
  }));
}

/** Removes a friend from your lists (kept on record so past expenses stay intact). Settle the balance first. */
export async function removeLocalFriend(friendId: string): Promise<void> {
  const removedAtMs = Date.now();
  await updateWithOutbox('local_friends', 'friend_update', friendId, 'removed_at_ms = ?', [removedAtMs], { removedAtMs });
}

/**
 * Records that a placeholder friend was matched to an email. friend_user_id stays null until a real
 * account claims it (it used to hold 'claimed-<id>', which is not a user id and the server refuses).
 */
export async function claimLocalFriend(friendId: string, claimedEmail: string): Promise<void> {
  const placeholderEmail = claimedEmail.trim() || null;
  const claimedAtMs = Date.now();
  await updateWithOutbox(
    'local_friends',
    'friend_update',
    friendId,
    'friend_user_id = NULL, placeholder_email = ?, claimed_at_ms = ?',
    [placeholderEmail, claimedAtMs],
    { placeholderEmail, claimedAtMs }
  );
}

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

export async function recordLocalConsent(
  userId: string,
  consentType: string,
  granted: boolean
): Promise<LocalConsentRecord> {
  const db = await getLocalDb();
  const record: LocalConsentRecord = {
    id: createUuidV4(),
    userId,
    consentType,
    granted,
    recordedAtMs: Date.now(),
  };
  await db.runAsync(
    `INSERT INTO local_consent_records (id, user_id, consent_type, granted, recorded_at_ms) VALUES (?, ?, ?, ?, ?)`,
    [record.id, record.userId, record.consentType, granted ? 1 : 0, record.recordedAtMs]
  );
  return record;
}

export async function listLocalConsents(): Promise<LocalConsentRecord[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    user_id: string;
    consent_type: string;
    granted: number;
    recorded_at_ms: number;
  }>(`SELECT * FROM local_consent_records ORDER BY recorded_at_ms DESC`);
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    consentType: r.consent_type,
    granted: r.granted === 1,
    recordedAtMs: r.recorded_at_ms,
  }));
}

export async function getLocalAllowlist(): Promise<string[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'capture_allowlist'`
  );
  if (rows.length === 0) {
    return Array.from(DEFAULT_WALLET_ALLOWLIST);
  }
  return JSON.parse(rows[0].value_json) as string[];
}

export async function setLocalAllowlist(packages: readonly string[]): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('capture_allowlist', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(Array.from(new Set(packages)))]
  );
}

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
    `UPDATE sync_outbox SET status = ?, attempts = ?, last_error = ?, updated_at_ms = ? WHERE id = ?`,
    [updated.status, updated.attempts, updated.lastError ?? null, updated.updatedAtMs, updated.id]
  );
  return updated;
}

export async function listLocalBudgets(): Promise<BudgetRule[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    space_id: string;
    category: string;
    limit_minor: number;
    currency: string;
    month_key: string | null;
  }>(`SELECT * FROM local_budgets ORDER BY category ASC`);
  return rows.map((r) => ({
    id: r.id,
    spaceId: r.space_id,
    category: r.category,
    limitMinor: r.limit_minor,
    currency: r.currency,
    monthKey: r.month_key,
  }));
}

export async function upsertLocalBudget(budget: Omit<BudgetRule, 'id'> & { id?: string }): Promise<BudgetRule> {
  const db = await getLocalDb();
  const record: BudgetRule = {
    id: budget.id ?? createUuidV4(),
    spaceId: budget.spaceId,
    category: budget.category.trim() || 'ALL',
    limitMinor: budget.limitMinor,
    currency: budget.currency.trim().toUpperCase(),
    monthKey: budget.monthKey ?? null,
  };
  await db.runAsync(
    `INSERT INTO local_budgets (id, space_id, category, limit_minor, currency, month_key)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET limit_minor = excluded.limit_minor, category = excluded.category`,
    [record.id, record.spaceId, record.category, record.limitMinor, record.currency, record.monthKey ?? null]
  );
  return record;
}

export async function listLocalRecurringRules(): Promise<RecurringRule[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    group_id: string | null;
    friend_link_id: string | null;
    description: string;
    amount_minor: number;
    currency: string;
    split_type: RecurringRule['splitType'];
    payer_id: string;
    participant_ids_json: string;
    frequency: RecurringRule['frequency'];
    next_due_ms: number;
    active: number;
    created_by: string;
    last_generated_ms: number | null;
  }>(`SELECT * FROM local_recurring_rules ORDER BY next_due_ms ASC`);
  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    friendLinkId: r.friend_link_id,
    description: r.description,
    amountMinor: r.amount_minor,
    currency: r.currency,
    splitType: r.split_type,
    payerId: r.payer_id,
    participantIds: JSON.parse(r.participant_ids_json) as string[],
    frequency: r.frequency,
    nextDueMs: r.next_due_ms,
    active: r.active === 1,
    createdBy: r.created_by,
    lastGeneratedMs: r.last_generated_ms,
  }));
}

export async function createLocalRecurringRule(
  rule: Omit<RecurringRule, 'id'>
): Promise<RecurringRule> {
  const db = await getLocalDb();
  const record: RecurringRule = { ...rule, id: createUuidV4() };
  await db.runAsync(
    `INSERT INTO local_recurring_rules (
      id, group_id, friend_link_id, description, amount_minor, currency, split_type,
      payer_id, participant_ids_json, frequency, next_due_ms, active, created_by, last_generated_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.groupId ?? null,
      record.friendLinkId ?? null,
      record.description,
      record.amountMinor,
      record.currency,
      record.splitType,
      record.payerId,
      JSON.stringify(record.participantIds),
      record.frequency,
      record.nextDueMs,
      record.active ? 1 : 0,
      record.createdBy,
      record.lastGeneratedMs ?? null,
    ]
  );
  return record;
}

export async function toggleLocalRecurringRule(id: string, active: boolean): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE local_recurring_rules SET active = ? WHERE id = ?`, [active ? 1 : 0, id]);
}

export async function runDueRecurringRules(nowMs = Date.now()): Promise<number> {
  const rules = await listLocalRecurringRules();
  const { dueInstances, updatedRules } = generateDueRecurringInstances(rules, nowMs);
  if (dueInstances.length === 0) return 0;

  const db = await getLocalDb();
  const alias = await getLocalIdentity();
  for (const due of dueInstances) {
    const entry: LedgerEntry = {
      id: createUuidV4(),
      idempotencyKey: due.idempotencyKey,
      kind: 'EXPENSE',
      groupId: due.groupId,
      friendLinkId: due.friendLinkId,
      createdBy: resolveParticipant(due.createdBy, alias),
      amountMinor: due.amountMinor,
      currency: due.currency,
      exchangeRateMicros: DEFAULT_EXCHANGE_RATE_MICROS,
      recurringRuleId: due.ruleId,
      splitType: 'equal',
      payers: [{ participantId: resolveParticipant(due.payerId, alias), paidMinor: due.amountMinor }],
      splits: splitEqual(
        due.amountMinor,
        due.participantIds.map((id) => resolveParticipant(id, alias))
      ),
      description: `${due.description} (Recurring)`,
      version: 1,
      createdAtMs: due.dueAtMs,
    };
    await appendLocalLedgerEntry(entry);
  }
  for (const r of updatedRules) {
    await db.runAsync(
      `UPDATE local_recurring_rules SET next_due_ms = ?, last_generated_ms = ? WHERE id = ?`,
      [r.nextDueMs, r.lastGeneratedMs ?? null, r.id]
    );
  }
  return dueInstances.length;
}

export async function listLocalMerchantRules(): Promise<MerchantRule[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    normalized_merchant: string;
    category: string;
    default_decision: SuggestedDecision;
    target_group_id: string | null;
    hit_count: number;
    updated_at_ms: number;
  }>(`SELECT * FROM local_merchant_rules ORDER BY hit_count DESC, updated_at_ms DESC`);
  return rows.map((r) => ({
    id: r.id,
    normalizedMerchant: r.normalized_merchant,
    category: r.category,
    defaultDecision: r.default_decision,
    targetGroupId: r.target_group_id,
    hitCount: r.hit_count,
    updatedAtMs: r.updated_at_ms,
  }));
}

export async function learnLocalMerchantRule(params: {
  merchant: string;
  category: string;
  defaultDecision: SuggestedDecision;
  targetGroupId?: string | null;
}): Promise<MerchantRule[]> {
  const current = await listLocalMerchantRules();
  const next = upsertMerchantRule(current, {
    id: createUuidV4(),
    merchant: params.merchant,
    category: params.category,
    defaultDecision: params.defaultDecision,
    targetGroupId: params.targetGroupId ?? null,
    nowMs: Date.now(),
  });
  const db = await getLocalDb();
  for (const rule of next) {
    await db.runAsync(
      `INSERT INTO local_merchant_rules (
        id, normalized_merchant, category, default_decision, target_group_id, hit_count, updated_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(normalized_merchant) DO UPDATE SET
        category = excluded.category,
        default_decision = excluded.default_decision,
        target_group_id = excluded.target_group_id,
        hit_count = excluded.hit_count,
        updated_at_ms = excluded.updated_at_ms`,
      [
        rule.id,
        rule.normalizedMerchant,
        rule.category,
        rule.defaultDecision,
        rule.targetGroupId ?? null,
        rule.hitCount,
        rule.updatedAtMs,
      ]
    );
  }
  return next;
}

export async function listLocalBalanceLinks(): Promise<LocalBalanceLink[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    share_token: string;
    group_id: string | null;
    title: string;
    currency: string;
    summary_json: string;
    revoked_at_ms: number | null;
    created_at_ms: number;
  }>(`SELECT * FROM local_balance_links ORDER BY created_at_ms DESC`);
  return rows.map((r) => ({
    id: r.id,
    shareToken: r.share_token,
    groupId: r.group_id,
    title: r.title,
    currency: r.currency,
    summaryJson: r.summary_json,
    revokedAtMs: r.revoked_at_ms,
    createdAtMs: r.created_at_ms,
  }));
}

export async function createLocalBalanceLink(params: {
  groupId: string | null;
  title: string;
  currency: string;
  summary: ReadonlyArray<{ fromName: string; toName: string; amountMinor: number }>;
}): Promise<LocalBalanceLink> {
  const db = await getLocalDb();
  const link: LocalBalanceLink = {
    id: createUuidV4(),
    // The token alone unlocks the public balance view, so it needs 128 secure random bits.
    shareToken: `jvr_${secureRandomHex(16)}`,
    groupId: params.groupId,
    title: params.title,
    currency: params.currency.toUpperCase(),
    summaryJson: JSON.stringify(params.summary),
    revokedAtMs: null,
    createdAtMs: Date.now(),
  };
  await db.runAsync(
    `INSERT INTO local_balance_links (id, share_token, group_id, title, currency, summary_json, revoked_at_ms, created_at_ms)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
    [
      link.id,
      link.shareToken,
      link.groupId,
      link.title,
      link.currency,
      link.summaryJson,
      link.createdAtMs,
    ]
  );
  return link;
}

export async function revokeLocalBalanceLink(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE local_balance_links SET revoked_at_ms = ? WHERE id = ?`, [
    Date.now(),
    id,
  ]);
}

/** The chosen app language; until the person picks one, the phone's language if DiviTap has it. */
export async function getLocalLocale(): Promise<AppLocale> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'app_locale'`
  );
  const parsed = rows.length > 0 ? (JSON.parse(rows[0].value_json) as unknown) : null;
  if (isAppLocale(parsed)) return parsed;
  let device: string | undefined;
  try {
    device = Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    device = undefined;
  }
  return localeFromDevice(device);
}

export async function setLocalLocale(locale: AppLocale): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('app_locale', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(locale)]
  );
}

export interface DigestSettings {
  readonly enabled: boolean;
  readonly hour: number;
}

export async function getLocalDigestSettings(): Promise<DigestSettings> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'digest_settings'`
  );
  if (rows.length === 0) return { enabled: false, hour: 20 };
  const parsed = JSON.parse(rows[0].value_json) as Partial<DigestSettings>;
  return {
    enabled: Boolean(parsed.enabled),
    hour: typeof parsed.hour === 'number' && parsed.hour >= 0 && parsed.hour <= 23 ? parsed.hour : 20,
  };
}

export async function setLocalDigestSettings(settings: DigestSettings): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('digest_settings', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(settings)]
  );
}

export async function getLocalHomeCurrency(): Promise<string> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'home_currency'`
  );
  if (rows.length === 0) {
    return detectDeviceDefaultCurrency();
  }
  const parsed = JSON.parse(rows[0].value_json) as string;
  return typeof parsed === 'string' && /^[A-Z]{3}$/.test(parsed.trim().toUpperCase())
    ? parsed.trim().toUpperCase()
    : detectDeviceDefaultCurrency();
}

export async function setLocalHomeCurrency(currency: string): Promise<void> {
  const clean = currency.trim().toUpperCase().slice(0, 3);
  if (!/^[A-Z]{3}$/.test(clean)) return;
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('home_currency', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(clean)]
  );
}

export async function getFirstLaunchGuideDone(): Promise<boolean> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ value_json: string }>(
    `SELECT value_json FROM local_app_settings WHERE key = 'first_launch_guide_done'`
  );
  if (rows.length === 0) return false;
  return Boolean(JSON.parse(rows[0].value_json));
}

export async function setFirstLaunchGuideDone(done: boolean): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO local_app_settings (key, value_json) VALUES ('first_launch_guide_done', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    [JSON.stringify(done)]
  );
}

export async function exportAllLocalData(): Promise<string> {
  const [
    groups,
    members,
    friends,
    ledger,
    spaces,
    personal,
    consents,
    outbox,
    budgets,
    recurringRules,
    merchantRules,
    balanceLinks,
  ] = await Promise.all([
    listLocalGroups(),
    listLocalGroupMembers(),
    listLocalFriends(),
    listLocalLedgerEntries(),
    listLocalPersonalSpaces(),
    listLocalPersonalEntries(),
    listLocalConsents(),
    listAllOutbox(),
    listLocalBudgets(),
    listLocalRecurringRules(),
    listLocalMerchantRules(),
    listLocalBalanceLinks(),
  ]);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      groups,
      members,
      friends,
      ledger,
      personalSpaces: spaces,
      personalEntries: personal,
      budgets,
      recurringRules,
      merchantRules,
      balanceLinks,
      consents,
      outbox,
    },
    null,
    2
  );
}

export async function deleteAndAnonymizeLocalData(): Promise<void> {
  const db = await getLocalDb();
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM local_personal_entries;
      DELETE FROM local_personal_spaces;
      DELETE FROM local_budgets;
      DELETE FROM local_merchant_rules;
      DELETE FROM local_balance_links;
      DELETE FROM local_capture_inbox;
      UPDATE local_recurring_rules SET active = 0;
      DELETE FROM local_consent_records;
      DELETE FROM local_friends;
      UPDATE local_group_members SET display_name = 'Deleted user', user_id = NULL WHERE role = 'owner';
      DELETE FROM local_identity;
      DELETE FROM sync_outbox;
    `);
  });
}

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
  await db.withTransactionAsync(async () => {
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

/** The placeholder id when it belongs to userId (rows written before sign-in), else userId itself. */
async function placeholderOwnedBy(userId: string): Promise<string> {
  const alias = await getLocalIdentity();
  return alias?.userId === userId ? LOCAL_PLACEHOLDER_USER_ID : userId;
}

type OutboxWriter = Pick<SQLite.SQLiteDatabase, 'runAsync'>;

/**
 * Callers use withTransactionAsync, never withExclusiveTransactionAsync: the exclusive one opens a
 * second connection without PRAGMA key, and every write then fails on the encrypted file.
 * Queues an upload in the caller's transaction, so the local write and its outbox row commit together.
 * Ids are deterministic: a repeat (or the backfill) never queues the same change twice.
 */
async function queueOutbox(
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

/** Updates one local row, bumps its version, and queues the change against the version it had. */
async function updateWithOutbox(
  table: 'local_groups' | 'local_group_members' | 'local_friends',
  entityType: 'group_update' | 'group_member_update' | 'friend_update',
  id: string,
  setSql: string,
  params: SQLite.SQLiteBindValue[],
  payload: Record<string, unknown>
): Promise<void> {
  const db = await getLocalDb();
  await db.withTransactionAsync(async () => {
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
  await db.withTransactionAsync(async () => {
    for (const g of groups) await queueOutbox(db, 'group', g.id, g);
    for (const m of members) {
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
    for (const f of friends) await queueOutbox(db, 'friend', f.id, f);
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

/** "Try again" on a failed upload: back to PENDING, attempts kept. */
export async function retryOutboxItem(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE sync_outbox SET status = 'PENDING', updated_at_ms = ? WHERE id = ? AND status = 'FAILED'`, [
    Date.now(),
    id,
  ]);
}

/** Drops a conflicting edit ("Use theirs"); the next download brings the other version. */
export async function dropOutboxItem(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`DELETE FROM sync_outbox WHERE id = ? AND status = 'CONFLICT' AND entity_type LIKE '%_update'`, [id]);
}

// ---- Download (Design 3) ----

export async function getAppSetting<T>(key: string): Promise<T | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ value_json: string }>(`SELECT value_json FROM local_app_settings WHERE key = ?`, [key]);
  return row ? (JSON.parse(row.value_json) as T) : null;
}

export async function setAppSetting(key: string, value: unknown): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`INSERT OR REPLACE INTO local_app_settings (key, value_json) VALUES (?, ?)`, [key, JSON.stringify(value)]);
}

const PULLED_COLUMNS = {
  local_groups: ['name', 'created_by', 'group_mode', 'trip_currency', 'archived_at', 'created_at_ms'],
  local_group_members: ['group_id', 'user_id', 'display_name', 'role', 'left_at_ms', 'joined_at_ms'],
  local_friends: ['owner_user_id', 'friend_user_id', 'display_name', 'placeholder_email', 'claimed_at_ms', 'created_at_ms', 'removed_at_ms'],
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
  await db.withTransactionAsync(async () => {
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
  await db.withTransactionAsync(async () => {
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
 */
export async function archiveGroupsMissingFromServer(serverGroupIds: ReadonlySet<string>): Promise<void> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT g.id FROM local_groups g
     WHERE g.archived_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM sync_outbox o WHERE o.entity_type = 'group' AND o.entity_id = g.id AND o.status <> 'SYNCED')`
  );
  const now = Date.now();
  for (const { id } of rows) {
    if (!serverGroupIds.has(id)) await db.runAsync(`UPDATE local_groups SET archived_at = ? WHERE id = ?`, [now, id]);
  }
}
