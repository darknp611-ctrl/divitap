import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import {
  blockingParent,
  classifySyncError,
  resolveCurrentIdentity,
  sortForUpload,
  type OutboxMutation,
  type SyncTransportResult,
} from '@juvaru/core';
import {
  backfillOutboxForAccount,
  getLocalIdentity,
  listAllOutbox,
  listLocalFriends,
  listLocalGroups,
  saveOutboxReconciliation,
  setOutboxNote,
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

  client = createClient(cfg.url, cfg.anonKey, {
    auth: {
      storage: secureAuthStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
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
    options: trimmedName ? { data: { full_name: trimmedName } } : undefined,
  });
  if (error) throw error;
  return data.session;
}

export async function resetPasswordForEmail(email: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase URL/anon key not configured');
  const { error } = await sb.auth.resetPasswordForEmail(email);
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.auth.signOut();
}

/** Sends one prepared write. Inserts are deduplicated by primary key; updates must match the version. */
export async function pushServerWrite(write: ServerWrite, item: OutboxMutation): Promise<SyncTransportResult> {
  const sb = getSupabaseClient();
  if (!sb) {
    return { status: 'TRANSIENT_ERROR', errorMessage: 'Supabase client unavailable' };
  }
  const table = sb.schema('juvaru').from(write.table);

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
export async function flushOutboxToSupabase(): Promise<{
  attempted: number;
  synced: number;
  conflicts: number;
  pending: number;
}> {
  let queue = await listAllOutbox();
  const pendingItems = sortForUpload(queue.filter((q) => q.status === 'PENDING'));

  // Signed out: nothing can be uploaded, so do not burn retries on guaranteed rejections.
  const session = await getCurrentSession();
  if (!session) {
    return { attempted: 0, synced: 0, conflicts: 0, pending: pendingItems.length };
  }

  const sessionUserId = session.user.id;
  const alias = await getLocalIdentity();
  if (resolveCurrentIdentity(sessionUserId, alias).state === 'linked') {
    await backfillOutboxForAccount(sessionUserId);
    queue = await listAllOutbox();
  }
  const [groups, friends] = await Promise.all([listLocalGroups(), listLocalFriends()]);
  const ctx: ServerRowContext = {
    sessionUserId,
    alias,
    friendUserIdById: new Map(friends.map((f) => [f.id, f.friendUserId])),
  };
  const parentName = new Map<string, string>([
    ...groups.map((g) => [`group:${g.id}`, g.name] as const),
    ...friends.map((f) => [`friend:${f.id}`, f.displayName] as const),
  ]);

  let synced = 0;
  let conflicts = 0;
  let remaining = 0;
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
  };
}

export async function deleteAndAnonymizeRemoteAccount(userId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  const { error } = await sb
    .schema('juvaru')
    .rpc('delete_and_anonymize_account', { target_uid: userId });
  if (error) throw error;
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
  const { error } = await sb.schema('juvaru').from('balance_share_links').insert({
    id: params.id,
    share_token: params.shareToken,
    owner_user_id: params.ownerUserId,
    group_id: params.groupId,
    title: params.title,
    currency: params.currency,
    summary_json: params.summary,
  });
  return !error;
}
