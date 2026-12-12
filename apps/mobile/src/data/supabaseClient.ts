import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import {
  classifySyncError,
  resolveLedgerEntry,
  type LedgerEntry,
  type OutboxMutation,
  type SyncTransportResult,
} from '@juvaru/core';
import { getLocalIdentity, getPendingOutbox, saveOutboxReconciliation } from './localDb';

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

export async function pushOutboxMutation(item: OutboxMutation): Promise<SyncTransportResult> {
  const sb = getSupabaseClient();
  if (!sb) {
    return { status: 'TRANSIENT_ERROR', errorMessage: 'Supabase client unavailable' };
  }

  if (item.entityType === 'ledger_entry') {
    const entry = item.payload as LedgerEntry;
    const { error } = await sb
      .schema('juvaru')
      .from('ledger_entries')
      .insert({
        id: entry.id,
        idempotency_key: entry.idempotencyKey,
        entry_kind: entry.kind,
        target_entry_id: entry.targetEntryId ?? null,
        group_id: entry.groupId ?? null,
        friend_link_id: entry.friendLinkId ?? null,
        created_by: entry.createdBy,
        amount_minor: entry.amountMinor,
        currency: entry.currency,
        exchange_rate_micros: entry.exchangeRateMicros,
        base_currency: entry.baseCurrency ?? null,
        recurring_rule_id: entry.recurringRuleId ?? null,
        split_type: entry.splitType ?? null,
        splits_json: entry.splits,
        description: entry.description,
        version: entry.version,
      });

    if (!error) {
      return { status: 'APPLIED', serverVersion: entry.version };
    }
    return classifySyncError(error.code, error.message, entry.version);
  }

  // Only ledger entries are ever queued today; anything else would otherwise retry forever.
  return { status: 'PERMANENT_ERROR', errorMessage: `Unsupported entityType: ${item.entityType}` };
}

export async function flushOutboxToSupabase(): Promise<{
  attempted: number;
  synced: number;
  conflicts: number;
  pending: number;
}> {
  const pendingItems = await getPendingOutbox();
  let synced = 0;
  let conflicts = 0;
  let remaining = 0;

  // Signed out: nothing can be uploaded, so do not burn retries on guaranteed rejections.
  const session = await getCurrentSession();
  if (!session) {
    return { attempted: 0, synced: 0, conflicts: 0, pending: pendingItems.length };
  }

  // Rows keep the placeholder id they were written with; resolve it to the linked account on the way out.
  const alias = await getLocalIdentity();
  for (const item of pendingItems) {
    const toSend =
      item.entityType === 'ledger_entry'
        ? { ...item, payload: resolveLedgerEntry(item.payload as LedgerEntry, alias) }
        : item;
    // Never upload someone else's rows under this session (unlinked placeholder, or another account's data).
    const createdBy = (toSend.payload as { createdBy?: string } | null)?.createdBy;
    if (createdBy && createdBy !== session.user.id) {
      remaining += 1;
      continue;
    }
    const result = await pushOutboxMutation(toSend);
    const updated = await saveOutboxReconciliation(item, result, Date.now());
    if (updated.status === 'SYNCED') synced += 1;
    else if (updated.status === 'CONFLICT') conflicts += 1;
    else remaining += 1;
  }

  return {
    attempted: pendingItems.length,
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
