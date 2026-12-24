import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canUse,
  createMockBilling,
  hasFeature,
  type BillingProvider,
  type Feature,
  type Resource,
  type Tier,
  type UseCheck,
  type Usage,
} from '@divitap/core';
import { getAppSetting, setAppSetting } from '../data/localDb';
import { getServerTier } from '../data/serverTier';
import type { AppDataSnapshot } from '../types/navigation';
import { computeUsage, monthStartMs } from './usage';

export const NOT_CONNECTED_MESSAGE = 'Billing not connected yet';
const TIER_KEY = 'tier';

export interface PurchaseResult {
  readonly ok: boolean;
  readonly message: string;
}

export interface Entitlements {
  readonly tier: Tier;
  readonly usage: Usage;
  canUse(resource: Resource): UseCheck;
  hasFeature(feature: Feature): boolean;
  upgrade(): Promise<PurchaseResult>;
  restore(): Promise<PurchaseResult>;
}

/** Release builds: no store is wired up yet, so nothing can be bought. */
const notConnected: BillingProvider = {
  getTier: async () => 'free',
  purchasePremium: async () => 'free',
  restore: async () => 'free',
};

/**
 * Current tier + this month's usage. Release builds use the plan the server holds for the account (free without one).
 * Debug builds use the in-memory mock billing, with its tier kept in app settings.
 */
export function useEntitlements(data: AppDataSnapshot, isDebugBuild: boolean): Entitlements {
  const [tier, setTier] = useState<Tier>('free');
  const billingRef = useRef<BillingProvider>(notConnected);

  useEffect(() => {
    let live = true;
    if (!isDebugBuild) {
      billingRef.current = notConnected;
      // Read after every sync, which is when a new answer can have arrived.
      void getServerTier(data.currentUserId).then((next) => live && setTier(next));
      return () => {
        live = false;
      };
    }
    void getAppSetting<Tier>(TIER_KEY).then((stored) => {
      if (!live) return;
      const initial: Tier = stored === 'premium' ? 'premium' : 'free';
      billingRef.current = createMockBilling(initial);
      setTier(initial);
    });
    return () => {
      live = false;
    };
  }, [isDebugBuild, data.currentUserId, data.lastSync]);

  const run = useCallback(
    async (action: 'purchasePremium' | 'restore'): Promise<PurchaseResult> => {
      if (!isDebugBuild) return { ok: false, message: NOT_CONNECTED_MESSAGE };
      const next = await billingRef.current[action]();
      setTier(next);
      await setAppSetting(TIER_KEY, next);
      return next === 'premium'
        ? { ok: true, message: 'DiviTap Premium is on (test billing).' }
        : { ok: false, message: action === 'restore' ? 'No purchase found.' : 'Purchase was not completed.' };
    },
    [isDebugBuild]
  );

  // Part of the key below, so the count starts again when a month begins while the app is open.
  const month = monthStartMs(Date.now());
  const { ledgerEntries, personalEntries, personalSpaces, captures, currentUserId } = data;
  const usage = useMemo(
    () => computeUsage({ ledgerEntries, personalEntries, personalSpaces, captures, currentUserId }, month),
    [month, ledgerEntries, personalEntries, personalSpaces, captures, currentUserId]
  );

  return useMemo(
    () => ({
      tier,
      usage,
      canUse: (resource: Resource) => canUse(tier, resource, usage),
      hasFeature: (feature: Feature) => hasFeature(tier, feature),
      upgrade: () => run('purchasePremium'),
      restore: () => run('restore'),
    }),
    [tier, usage, run]
  );
}
