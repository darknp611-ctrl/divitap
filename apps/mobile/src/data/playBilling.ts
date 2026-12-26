import { divitapCapture } from '../native/divitapCapture';
import { getServerTier, refreshServerTier } from './serverTier';
import { getCurrentSession, getSupabaseClient } from './supabaseClient';

export type PurchaseOutcome = 'premium' | 'pending' | 'none' | 'signedOut';

/** Hands a purchase to the server, which asks Google about it and sets the plan. */
async function confirm(purchaseToken: string): Promise<string> {
  const { data, error } = await getSupabaseClient()!.functions.invoke<{ tier: string }>('play-billing', { body: { purchaseToken } });
  if (error) throw error;
  await refreshServerTier();
  return data?.tier ?? 'free';
}

const outcome = (tier: string): PurchaseOutcome => (tier === 'premium' || tier === 'pending' ? tier : 'none');

export async function buyPremium(offerToken: string): Promise<PurchaseOutcome> {
  const session = await getCurrentSession();
  if (!session || !getSupabaseClient()) return 'signedOut';
  const token = await divitapCapture.buyPremium(offerToken, session.user.id);
  return token ? outcome(await confirm(token)) : 'none';
}

/** The subscription of this phone's Google account, if it belongs to the signed-in account. */
export async function restorePremium(): Promise<PurchaseOutcome> {
  if (!(await getCurrentSession()) || !getSupabaseClient()) return 'signedOut';
  let best: PurchaseOutcome = 'none';
  let failure: unknown = null;
  for (const token of await divitapCapture.getOwnedPremium()) {
    try {
      const found = outcome(await confirm(token));
      if (found === 'premium') return found;
      if (found === 'pending') best = found;
    } catch (err) {
      failure = err;
    }
  }
  if (failure && best === 'none') throw failure;
  return best;
}

let lastCheck = { userId: '', atMs: 0 };

/** After a sync: finishes a purchase that was cut off and notices a renewal. At most once an hour for each account. */
export async function claimPremium(): Promise<void> {
  if (divitapCapture.isDebugBuild()) return;
  const userId = (await getCurrentSession())?.user.id;
  if (!userId || (await getServerTier(userId)) === 'premium') return;
  if (lastCheck.userId === userId && Date.now() - lastCheck.atMs < 3_600_000) return;
  lastCheck = { userId, atMs: Date.now() };
  await restorePremium();
}
