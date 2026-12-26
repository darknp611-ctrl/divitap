import type { Tier } from '@divitap/core';
import { getAppSetting, setAppSetting } from './localDb';
import { getCurrentSession, getSupabaseClient } from './supabaseClient';

/** The last answer is kept, so a paid plan still works offline until it ends. */
interface SavedTier {
  readonly userId: string;
  readonly tier: string;
  readonly expiresAtMs: number | null;
}
const KEY = 'server_tier';

/** Reads the plan the server holds for this account. Only the server can write it; no row means free. */
export async function refreshServerTier(): Promise<void> {
  const session = await getCurrentSession();
  const sb = getSupabaseClient();
  if (!session || !sb) return;
  const userId = session.user.id;
  const { data, error } = await sb.schema('divitap').from('entitlements').select('tier, expires_at').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  await setAppSetting(KEY, {
    userId,
    tier: data?.tier ?? 'free',
    expiresAtMs: data?.expires_at ? Date.parse(data.expires_at) : null,
  } satisfies SavedTier);
}

export async function getServerTier(userId: string): Promise<Tier> {
  const saved = await getAppSetting<SavedTier>(KEY);
  const valid = saved?.userId === userId && (saved.expiresAtMs === null || saved.expiresAtMs > Date.now());
  return valid && saved.tier === 'premium' ? 'premium' : 'free';
}
