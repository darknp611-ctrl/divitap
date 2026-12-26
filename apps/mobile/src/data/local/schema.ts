import * as SQLite from 'expo-sqlite';
import { getOrCreateDatabaseKey } from '../keystore';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Everything up to app version 0.1.0. Safe on a new phone and on one that already has some of it; never edit it again. */
async function baseSchema(db: SQLite.SQLiteDatabase): Promise<void> {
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

    -- Which profile a captured payment was filed into (set only when the user confirms the route).
    CREATE TABLE IF NOT EXISTS local_personal_recurring (
      id TEXT PRIMARY KEY NOT NULL,
      space_id TEXT NOT NULL,
      source_entry_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      category TEXT NOT NULL,
      merchant TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      frequency TEXT NOT NULL,
      next_due_ms INTEGER NOT NULL,
      anchor_day INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_capture_routes (
      capture_id TEXT PRIMARY KEY NOT NULL,
      space_id TEXT NOT NULL,
      routed_at_ms INTEGER NOT NULL
    );

    -- Payments captured by hand (Personal > Capture Payment); they wait here until routed to a profile.
    CREATE TABLE IF NOT EXISTS local_pending_payments (
      id TEXT PRIMARY KEY NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      merchant TEXT NOT NULL,
      category TEXT NOT NULL,
      month_key TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      routed_space_id TEXT,
      routed_at_ms INTEGER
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
  const addedColumns = [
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
    // Personal entries can be income; older rows stay expenses.
    `ALTER TABLE local_personal_entries ADD COLUMN kind TEXT NOT NULL DEFAULT 'expense';`,
    // Profile type: 'standard' or 'debt' (debt payments are income-kind entries, so no extra table).
    // How a debt payment was paid (Cash, Debit, ...).
    `ALTER TABLE local_personal_entries ADD COLUMN paid_from TEXT;`,
    `ALTER TABLE local_personal_spaces ADD COLUMN kind TEXT NOT NULL DEFAULT 'standard';`,
    // A payment waiting for a profile can be an earning.
    `ALTER TABLE local_pending_payments ADD COLUMN kind TEXT NOT NULL DEFAULT 'expense';`,
    // Recurring rules keep an uneven split, their start day and the first expense's rate.
    `ALTER TABLE local_recurring_rules ADD COLUMN shares_json TEXT;`,
    `ALTER TABLE local_recurring_rules ADD COLUMN anchor_day INTEGER;`,
    `ALTER TABLE local_recurring_rules ADD COLUMN exchange_rate_micros INTEGER;`,
    `ALTER TABLE local_recurring_rules ADD COLUMN base_currency TEXT;`,
    // The group's picture: 'icon:<n>' or a photo path in the group's own storage folder.
    `ALTER TABLE local_groups ADD COLUMN logo TEXT;`,
    // How often the server refused an upload (network failures are not counted).
    `ALTER TABLE sync_outbox ADD COLUMN rejections INTEGER NOT NULL DEFAULT 0;`,
  ];
  for (const sql of addedColumns) {
    try {
      await db.execAsync(sql);
    } catch (err) {
      // Only "already there" is expected; a full disk or a locked file must not be hidden.
      if (!/duplicate column/i.test(String(err))) throw err;
    }
  }

  await db.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_local_ledger_group ON local_ledger_entries (group_id);
    CREATE INDEX IF NOT EXISTS idx_local_ledger_friend ON local_ledger_entries (friend_link_id);
    CREATE INDEX IF NOT EXISTS idx_local_members_group ON local_group_members (group_id);
    CREATE INDEX IF NOT EXISTS idx_local_personal_space_month ON local_personal_entries (space_id, month_key);
    CREATE INDEX IF NOT EXISTS idx_sync_outbox_status ON sync_outbox (status);
  `);
}

/** Step n brings the database from version n to n + 1. Add new steps at the end; never change one that has shipped. */
const STEPS: readonly ((db: SQLite.SQLiteDatabase) => Promise<void>)[] = [
  baseSchema,
  // The linked friend's side of a 1:1 row: the owner's name, and whether the friend took it off their own list.
  (db) =>
    db.execAsync(`
      ALTER TABLE local_friends ADD COLUMN owner_name TEXT;
      ALTER TABLE local_friends ADD COLUMN friend_removed_at_ms INTEGER;
    `),
];

/** Runs only the steps this phone has not had yet, so a normal start does one quick read. */
async function upgradeSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (let v = row?.user_version ?? 0; v < STEPS.length; v++) {
    // Together, so a phone that dies halfway never repeats a step that already changed the tables.
    await db.withTransactionAsync(async () => {
      await STEPS[v](db);
      await db.execAsync(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

export async function getLocalDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const key = await getOrCreateDatabaseKey();
      const db = await SQLite.openDatabaseAsync('divitap_local.db');
      await db.execAsync(`PRAGMA key = '${key}';`);
      await upgradeSchema(db);
      return db;
    })();
    // A failed open must not be remembered, or every later call fails until the app restarts.
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

let txTail: Promise<unknown> = Promise.resolve();

/**
 * Runs `task` in a transaction once every earlier one has finished. All callers share one connection, and
 * two transactions on it at once roll each other back. Never nest: the inner call would wait forever.
 * Not withExclusiveTransactionAsync: that opens a second connection without the encryption key.
 */
export function inTransaction(db: Pick<SQLite.SQLiteDatabase, 'withTransactionAsync'>, task: () => Promise<void>): Promise<void> {
  const run = txTail.then(() => db.withTransactionAsync(task));
  txTail = run.catch(() => undefined);
  return run;
}
