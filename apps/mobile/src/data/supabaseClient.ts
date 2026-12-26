import { createClient, type Session, type SupabaseClient as SupabaseClientOf } from '@supabase/supabase-js';
import type { Database, Json } from './database.types';

type SupabaseClient = SupabaseClientOf<Database, 'divitap'>;
import * as SecureStore from 'expo-secure-store';
import {
  blockingParent,
  classifySyncError,
  cursorFilter,
  MIN_UUID,
  nameFromAccount,
  otherAccount,
  PULL_PAGE_SIZE,
  pullStart,
  resolveCurrentIdentity,
  sortForUpload,
  type LedgerEntry,
  type OutboxMutation,
  type PullCursor,
  type SyncTransportResult,
} from '@divitap/core';
import {
  applyPulledLedgerEntries,
  applyPulledPersonalEntries,
  applyPulledPersonalSpaces,
  applyPulledRows,
  archiveGroupsMissingFromServer,
  backfillOutboxForAccount,
  clearPersonalSync,
  getAppSetting,
  getLocalIdentity,
  getOrCreateDefaultPersonalSpace,
  isPersonalSyncOn,
  listAllOutbox,
  listFriendLinks,
  listLocalFriends,
  listLocalGroups,
  queueAllPersonal,
  requeueOutboxItem,
  saveOutboxReconciliation,
  setAppSetting,
  setOutboxNote,
  type PersonalEntryRecord,
} from './localDb';
import { toServerWrite, type ServerRowContext, type ServerWrite } from './serverRows';

const secureAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    return SecureStore.getItemAsync(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    await SecureStore.setItemAsync(key, value);
  },
  async removeItem(key: string): Promise<void> {
    await SecureStore.deleteItemAsync(key);
  },
};

let client: SupabaseClient | null = null;

export function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function getSupabaseClient(): SupabaseClient | null {
  if (client) return client;
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  client = createClient<Database, 'divitap'>(cfg.url, cfg.anonKey, {
    auth: {
      storage: secureAuthStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      // Reset and confirmation links come back as divitap://...?code=; the app exchanges the code (Design 4).
      flowType: 'pkce',
    },
  });
  return client;
}

export async function getCurrentSession(): Promise<Session | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

/** The name other members see: the name typed in the app or at sign-up, else the part of the email before @. */
export function accountDisplayName(session: Session | null): string | null {
  return session ? nameFromAccount(session.user.user_metadata, session.user.email) : null;
}

export async function signInWithEmail(email: string, password: string): Promise<Session | null> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  fullName?: string
): Promise<Session | null> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  const trimmedName = fullName?.trim();
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: 'divitap://auth-callback',
      ...(trimmedName ? { data: { full_name: trimmedName } } : {}),
    },
  });
  if (error) throw error;
  return data.session;
}

export async function resetPasswordForEmail(email: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: 'divitap://reset-password' });
  if (error) throw error;
}

/** Finishes a reset or confirmation link on the phone that asked for it (PKCE). */
export async function exchangeAuthCode(code: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  const { error } = await sb.auth.exchangeCodeForSession(code);
  if (error) throw error;
}

export async function updatePassword(password: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw error;
}

export async function resendSignupEmail(email: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: 'divitap://auth-callback' } });
  if (error) throw error;
}

// Set before a sign-out the user asked for, so the listener can tell it from an expired session.
let expectingSignOut = false;

export async function signOut(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  expectingSignOut = true;
  try {
    // The listener below runs before this returns.
    await sb.auth.signOut();
  } finally {
    expectingSignOut = false;
  }
}

/** Calls back when the session ends without the user signing out (expired or revoked). */
export function subscribeUnexpectedSignOut(onSignedOut: () => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => undefined;
  const { data } = sb.auth.onAuthStateChange((event) => {
    if (event !== 'SIGNED_OUT') return;
    if (!expectingSignOut) onSignedOut();
  });
  return () => data.subscription.unsubscribe();
}

/** Sends one prepared write. Inserts are deduplicated by primary key; updates must match the version. */
export async function pushServerWrite(write: ServerWrite, item: OutboxMutation): Promise<SyncTransportResult> {
  // The table is chosen at run time by the outbox, so rows are shaped in serverRows.ts; the generated types cannot check this call.
  const sb = getSupabaseClient() as unknown as SupabaseClientOf | null;
  if (!sb) {
    return { status: 'TRANSIENT_ERROR', errorMessage: 'Supabase client unavailable' };
  }
  if (write.kind === 'rpc') {
    const { error } = await sb.schema('divitap').rpc(write.fn, write.args);
    return error ? classifySyncError(error.code, error.message) : { status: 'APPLIED', serverVersion: 1 };
  }
  const table = sb.schema('divitap').from(write.table);

  if (write.kind === 'personal') {
    // Nothing matching means the row is already gone, which leaves nothing to change.
    const { error } = await (write.fields ? table.update(write.fields) : table.delete()).eq(write.column, write.value);
    return error ? classifySyncError(error.code, error.message) : { status: 'APPLIED', serverVersion: 1 };
  }

  if (write.kind === 'insert') {
    const { error } = await table.insert(write.row);
    if (!error) return { status: 'APPLIED', serverVersion: Number(write.row.version ?? 1) };
    return classifySyncError(error.code, error.message, Number(write.row.version ?? 1));
  }

  const { data, error } = await table
    .update(write.fields)
    .eq('id', write.id)
    .eq('version', item.expectedVersion)
    .select('id');
  if (error) return classifySyncError(error.code, error.message);
  if (data && data.length > 0) return { status: 'APPLIED', serverVersion: item.expectedVersion + 1 };

  // Nothing matched: either the row changed elsewhere (conflict) or we may not see or change it.
  const { data: current } = await table.select('version').eq('id', write.id).maybeSingle();
  if (!current) return { status: 'PERMANENT_ERROR', errorMessage: 'Not allowed to change this row' };
  return {
    status: 'CONFLICT',
    serverVersion: (current as { version: number }).version,
    errorMessage: 'Changed on another device',
  };
}

/**
 * Uploads the outbox parent-first (Design 2): groups, members, friends, their updates, then ledger rows.
 * A child waits while its parent is still queued; if the parent was refused, the child says why.
 */
export function flushOutboxToSupabase(): Promise<FlushResult> {
  const run = flushTail.then(flushOnce);
  flushTail = run.catch(() => undefined);
  return run;
}

interface FlushResult {
  attempted: number;
  synced: number;
  conflicts: number;
  pending: number;
  /** Pushes that failed for a reason that may pass; skipped items are not counted (Design 5). */
  transient: number;
}

// One upload at a time: two at once would send the same edit twice and report a conflict with yourself.
let flushTail: Promise<unknown> = Promise.resolve();

async function flushOnce(): Promise<FlushResult> {
  let queue = await listAllOutbox();
  const pendingItems = sortForUpload(queue.filter((q) => q.status === 'PENDING'));

  // Signed out: nothing can be uploaded, so do not burn retries on guaranteed rejections.
  const session = await getCurrentSession();
  if (!session) {
    return { attempted: 0, synced: 0, conflicts: 0, pending: pendingItems.length, transient: 0 };
  }

  const sessionUserId = session.user.id;
  const alias = await getLocalIdentity();
  const linked = resolveCurrentIdentity(sessionUserId, alias).state === 'linked';
  if (linked) {
    await backfillOutboxForAccount(sessionUserId);
    queue = await listAllOutbox();
  }
  const [groups, friends] = await Promise.all([listLocalGroups(), listLocalFriends()]);
  const ctx: ServerRowContext = {
    sessionUserId,
    sessionUserName: accountDisplayName(session) ?? 'Member',
    alias,
    friendUserIdById: new Map(friends.map((f) => [f.id, otherAccount(f, session.user.id)])),
    personalSync: linked && (await isPersonalSyncOn()),
  };
  const parentName = new Map<string, string>([
    ...groups.map((g) => [`group:${g.id}`, g.name] as const),
    ...friends.map((f) => [`friend:${f.id}`, f.displayName] as const),
  ]);

  let synced = 0;
  let conflicts = 0;
  let remaining = 0;
  let transient = 0;
  const toUpload = sortForUpload(queue.filter((q) => q.status === 'PENDING'));
  for (const item of toUpload) {
    const block = blockingParent(item, queue);
    if (block) {
      remaining += 1;
      if (block.reason === 'failed') {
        const name = parentName.get(block.parentKey) ?? 'an earlier change';
        await setOutboxNote(item.id, `Waiting for ${name}, which could not sync`);
      }
      continue;
    }
    // Never upload someone else's rows under this session (unlinked placeholder, or another account's data).
    const write = toServerWrite(item, ctx);
    if (!write) {
      remaining += 1;
      continue;
    }
    const result = await pushServerWrite(write, item);
    if (result.status === 'TRANSIENT_ERROR') transient += 1;
    const updated = await saveOutboxReconciliation(item, result, Date.now());
    queue = queue.map((q) => (q.id === updated.id ? updated : q));
    if (updated.status === 'SYNCED') synced += 1;
    else if (updated.status === 'CONFLICT') conflicts += 1;
    else remaining += 1;
  }

  return {
    attempted: toUpload.length,
    synced,
    conflicts,
    pending: remaining,
    transient,
  };
}

export async function deleteAndAnonymizeRemoteAccount(userId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  const { error } = await sb
    .schema('divitap')
    .rpc('delete_and_anonymize_account', { target_uid: userId });
  if (error) throw error;
  // The account is gone: end the session as a sign-out the user asked for.
  await signOut();
}

export async function publishRemoteBalanceLink(params: {
  id: string;
  shareToken: string;
  ownerUserId: string;
  groupId: string | null;
  title: string;
  currency: string;
  summary: unknown[];
}): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return false;
  const { error } = await sb.schema('divitap').from('balance_share_links').insert({
    id: params.id,
    share_token: params.shareToken,
    owner_user_id: params.ownerUserId,
    group_id: params.groupId,
    title: params.title,
    currency: params.currency,
    summary_json: params.summary as Json[],
  });
  return !error;
}

/** Puts today's balances behind a link that is already shared. False when the server no longer has a working one. */
export async function refreshRemoteBalanceLink(id: string, params: { title: string; currency: string; summary: readonly unknown[] }): Promise<boolean> {
  const { data, error } = await requireClient()
    .schema('divitap')
    .from('balance_share_links')
    .update({ title: params.title, currency: params.currency, summary_json: params.summary as Json[] })
    .eq('id', id)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('id');
  if (error) throw error;
  return data.length > 0;
}

export interface GroupInvitation {
  readonly inviteId: string;
  readonly groupName: string;
  readonly inviterName: string;
}

function requireClient(): SupabaseClient {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  return sb;
}

/**
 * Creates an invitation on the server (Design 2). Returns the code for a link invite, null for email or
 * phone. The group must already be uploaded, so the caller syncs first.
 */
export async function createGroupInvite(params: {
  groupId: string;
  channel: 'link' | 'email' | 'phone';
  target?: string | null;
  memberId?: string | null;
}): Promise<string | null> {
  const { data, error } = await requireClient()
    .schema('divitap')
    .rpc('create_group_invite', {
      p_group_id: params.groupId,
      p_channel: params.channel,
      p_target: params.target ?? undefined,
      p_member_id: params.memberId ?? undefined,
    });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function listMyInvitations(): Promise<GroupInvitation[]> {
  const { data, error } = await requireClient().schema('divitap').rpc('my_invitations');
  if (error) throw error;
  return ((data ?? []) as { invite_id: string; group_name: string; inviter_name: string }[]).map((r) => ({
    inviteId: r.invite_id,
    groupName: r.group_name,
    inviterName: r.inviter_name,
  }));
}

/** Accepts a link invite (by its code) or an email/phone invite (by id). Returns the group id. */
export async function acceptGroupInvite(by: { code: string } | { inviteId: string }): Promise<string> {
  const sb = requireClient().schema('divitap');
  const { data, error } =
    'code' in by
      ? await sb.rpc('accept_group_invite', { p_token: by.code })
      : await sb.rpc('accept_group_invite_by_id', { p_invite_id: by.inviteId });
  if (error) throw error;
  // The group's older rows became readable just now, and saved cursors would skip them.
  await setAppSetting('pull_reset', true);
  return data as string;
}

/** A code that links the other person's own account to a friend in your list. The friend is uploaded first. */
export async function createFriendInvite(friendId: string): Promise<string> {
  const { data, error } = await requireClient().schema('divitap').rpc('create_friend_invite', { p_friend_id: friendId });
  if (error) throw error;
  return `F-${data}`;
}

export async function acceptFriendInvite(token: string): Promise<void> {
  const { error } = await requireClient().schema('divitap').rpc('accept_friend_invite', { p_token: token });
  if (error) throw error;
}

export async function declineGroupInvite(inviteId: string): Promise<void> {
  const { error } = await requireClient().schema('divitap').rpc('decline_group_invite_by_id', { p_invite_id: inviteId });
  if (error) throw error;
}

const UPDATE_TABLE: Partial<Record<OutboxMutation['entityType'], string>> = {
  group_update: 'groups',
  group_member_update: 'group_members',
  friend_update: 'friends',
};

/** "Keep mine": re-queues the edit against the version the server has now, then uploads it. */
export async function keepMineForConflict(item: OutboxMutation): Promise<void> {
  const table = UPDATE_TABLE[item.entityType];
  if (!table) return;
  const { data, error } = await (requireClient() as unknown as SupabaseClientOf)
    .schema('divitap')
    .from(table)
    .select('version')
    .eq('id', item.entityId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('This row is no longer available');
  await requeueOutboxItem(item.id, (data as { version: number }).version);
  await flushOutboxToSupabase();
}

/**
 * Tells `onChange` when someone adds to this group or 1:1 link. Only a signal: the normal download brings the
 * rows. If the connection cannot be made, the 30-second download still does.
 */
export function watchSharedEntries(where: { groupId: string } | { friendId: string }, onChange: () => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => undefined;
  const filter = 'groupId' in where ? `group_id=eq.${where.groupId}` : `friend_link_id=eq.${where.friendId}`;
  const channel = sb
    .channel(`entries:${filter}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'divitap', table: 'ledger_entries', filter }, onChange)
    .subscribe();
  return () => void sb.removeChannel(channel);
}

const ms = (iso: string | null | undefined): number | null => (iso ? Date.parse(iso) : null);

type PulledTable = 'groups' | 'group_members' | 'friends' | 'ledger_entries' | 'personal_spaces' | 'personal_entries';

/** Reads every row of one table after its saved cursor, page by page; applies each page before the next. */
async function pullTable(
  sb: SupabaseClient,
  table: PulledTable,
  sortColumn: 'updated_at' | 'received_at',
  apply: (rows: Record<string, unknown>[]) => Promise<void>
): Promise<void> {
  // Ledger rows are pulled on the server's receive time; the old cursor held a phone-set created_at.
  const key = sortColumn === 'received_at' ? `pull_cursor_${table}_v2` : `pull_cursor_${table}`;
  let cursor = pullStart(await getAppSetting<PullCursor>(key));
  for (;;) {
    let q = sb.schema('divitap').from(table).select('*');
    if (cursor) q = q.or(cursorFilter(sortColumn, cursor));
    const { data, error } = await q.order(sortColumn, { ascending: true }).order('id', { ascending: true }).limit(PULL_PAGE_SIZE);
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    if (rows.length === 0) return;
    await apply(rows);
    const last = rows[rows.length - 1];
    cursor = { at: String(last[sortColumn]), id: String(last.id) };
    await setAppSetting(key, cursor);
    if (rows.length < PULL_PAGE_SIZE) return;
  }
}

/** Every group this account can read. In pages: the server cuts one answer off at 1,000 rows without saying so. */
async function readableGroupIds(sb: SupabaseClient): Promise<Set<string>> {
  const ids = new Set<string>();
  let last = MIN_UUID;
  for (;;) {
    const { data, error } = await sb.schema('divitap').from('groups').select('id').gt('id', last).order('id', { ascending: true }).limit(1000);
    if (error) throw error;
    if (data.length === 0) return ids;
    for (const g of data) ids.add(g.id);
    last = data[data.length - 1].id;
  }
}

/**
 * Downloads what other members (and your other devices) wrote (Design 3): groups, members, your friends,
 * then ledger rows, then your personal entries if you turned personal sync on. Row-level security decides what is readable.
 * Returns how many ledger rows were new.
 */
export async function pullFromSupabase(): Promise<number> {
  const sb = getSupabaseClient();
  const session = await getCurrentSession();
  if (!sb || !session) return 0;
  // Data on this phone that belongs to another account must not be mixed with this account's rows.
  if (resolveCurrentIdentity(session.user.id, await getLocalIdentity()).state !== 'linked') return 0;

  // Applying a row twice is harmless, so after joining a group everything shared is read again from the start.
  if (await getAppSetting<boolean>('pull_reset')) {
    await setAppSetting('pull_reset', false);
    for (const key of ['pull_cursor_groups', 'pull_cursor_group_members', 'pull_cursor_ledger_entries_v2']) {
      await setAppSetting(key, null);
    }
  }

  await pullTable(sb, 'groups', 'updated_at', async (rows) => {
    await applyPulledRows(
      'local_groups',
      rows.map((r) => ({
        id: String(r.id),
        version: Number(r.version),
        values: [r.name as string, r.created_by as string, (r.group_mode as string) ?? 'standard', (r.trip_currency as string) ?? null, ms(r.archived_at as string), ms(r.created_at as string) ?? Date.now(), (r.logo as string) ?? null],
      }))
    );
  });
  await pullTable(sb, 'group_members', 'updated_at', async (rows) => {
    await applyPulledRows(
      'local_group_members',
      rows.map((r) => ({
        id: String(r.id),
        version: Number(r.version),
        values: [
          r.group_id as string,
          (r.user_id as string) ?? null,
          (r.display_name as string) ?? (r.placeholder_name as string) ?? 'Unknown member',
          (r.role as string) ?? 'member',
          ms(r.left_at as string),
          ms(r.joined_at as string) ?? Date.now(),
        ],
      }))
    );
  });
  await pullTable(sb, 'friends', 'updated_at', async (rows) => {
    // A link you just accepted: its older entries became readable now, and the saved cursor would skip them.
    const known = new Set((await listFriendLinks()).map((l) => l.id));
    if (rows.some((r) => r.friend_user_id === session.user.id && !known.has(String(r.id)))) {
      await setAppSetting('pull_cursor_ledger_entries_v2', null);
    }
    await applyPulledRows(
      'local_friends',
      rows.map((r) => ({
        id: String(r.id),
        version: Number(r.version),
        values: [r.owner_user_id as string, (r.friend_user_id as string) ?? null, r.display_name as string, (r.placeholder_email as string) ?? null, ms(r.claimed_at as string), ms(r.created_at as string) ?? Date.now(), ms(r.removed_at as string), (r.owner_name as string) ?? null, ms(r.friend_removed_at as string)],
      }))
    );
  });
  let newEntries = 0;
  await pullTable(sb, 'ledger_entries', 'received_at', async (rows) => {
    newEntries += await applyPulledLedgerEntries(
      rows.map((r) => {
        const amountMinor = Number(r.amount_minor);
        const payers = r.payers_json as LedgerEntry['payers'] | null;
        return {
          id: String(r.id),
          // Keys are unique per author on the server. Another author's key is namespaced so it can never
          // collide with (and silently replace) a row this phone wrote itself.
          // Rows pulled before this change keep their raw key; harmless, they are skipped by id.
          idempotencyKey:
            String(r.created_by) === session.user.id
              ? String(r.idempotency_key)
              : `${String(r.created_by)}:${String(r.idempotency_key)}`,
          kind: r.entry_kind as LedgerEntry['kind'],
          targetEntryId: (r.target_entry_id as string) ?? null,
          groupId: (r.group_id as string) ?? null,
          friendLinkId: (r.friend_link_id as string) ?? null,
          createdBy: String(r.created_by),
          amountMinor,
          currency: String(r.currency),
          exchangeRateMicros: Number(r.exchange_rate_micros),
          baseCurrency: (r.base_currency as string) ?? null,
          recurringRuleId: (r.recurring_rule_id as string) ?? null,
          category: (r.category as string) ?? null,
          splitType: (r.split_type as LedgerEntry['splitType']) ?? null,
          // Rows uploaded before payers were sent (Design 2) were always paid in full by their author.
          payers: payers && payers.length > 0 ? payers : [{ participantId: String(r.created_by), paidMinor: amountMinor }],
          splits: (r.splits_json as LedgerEntry['splits']) ?? [],
          description: String(r.description ?? ''),
          version: Number(r.version),
          createdAtMs: ms(r.created_at as string) ?? Date.now(),
        };
      })
    );
  });

  await archiveGroupsMissingFromServer(await readableGroupIds(sb));
  if (await isPersonalSyncOn()) {
    const outbox = await listAllOutbox();
    const { data: spaces, error: spacesError } = await sb.schema('divitap').from('personal_spaces').select('id').limit(1);
    if (spacesError) throw spacesError;
    // Nothing on the server and nothing waiting: another device turned sync off, so do not bring the copy back.
    if (spaces.length === 0 && !outbox.some((o) => o.entityType === 'personal_space' && o.status !== 'SYNCED')) await clearPersonalSync();
    else await pullPersonal(sb, session.user.id);
  }
  return newEntries;
}

async function pullPersonal(sb: SupabaseClient, userId: string): Promise<void> {
  await pullTable(sb, 'personal_spaces', 'received_at', (rows) =>
    applyPulledPersonalSpaces(
      rows.map((r) => ({
        id: String(r.id),
        ownerUserId: userId,
        name: String(r.name),
        currency: String(r.currency),
        createdAtMs: ms(r.created_at as string) ?? Date.now(),
        kind: r.kind === 'debt' ? 'debt' : 'standard',
      }))
    )
  );
  // Two phones each start with a default profile; this folds them into the older one.
  const defaultSpace = await getOrCreateDefaultPersonalSpace(userId);
  await pullTable(sb, 'personal_entries', 'received_at', (rows) =>
    applyPulledPersonalEntries(
      rows.map((r) => ({
        id: String(r.id),
        idempotencyKey: String(r.idempotency_key),
        spaceId: String(r.space_id),
        amountMinor: Number(r.amount_minor),
        currency: String(r.currency),
        category: String(r.category),
        merchant: String(r.merchant),
        monthKey: String(r.month_key),
        isReimbursable: Boolean(r.is_reimbursable),
        reimbursementStatus: r.reimbursement_status as PersonalEntryRecord['reimbursementStatus'],
        isMonthClosing: Boolean(r.is_month_closing),
        createdAtMs: ms(r.created_at as string) ?? Date.now(),
        kind: r.kind === 'income' ? 'income' : 'expense',
        ...(r.paid_from ? { paidFrom: String(r.paid_from) } : {}),
      })),
      defaultSpace.id
    )
  );
}

/**
 * Turns the private server copy of personal profiles and entries on or off. Off removes the copy for every
 * device and keeps what is on this phone; if the removal fails, sync stays on and this throws.
 */
export function setPersonalSync(on: boolean): Promise<void> {
  // In line with uploads, so none can land after the copy was removed.
  const run = flushTail.then(async () => {
    const sb = requireClient();
    const session = await getCurrentSession();
    if (!session || resolveCurrentIdentity(session.user.id, await getLocalIdentity()).state !== 'linked') {
      throw new Error('Sign in first');
    }
    if (on) {
      await clearPersonalSync();
      await pullPersonal(sb, session.user.id);
      await setAppSetting('personal_sync_user', session.user.id);
      await queueAllPersonal();
      return;
    }
    const { error } = await sb.schema('divitap').rpc('delete_my_personal_data');
    if (error) throw error;
    await clearPersonalSync();
  });
  flushTail = run.catch(() => undefined);
  return run;
}
