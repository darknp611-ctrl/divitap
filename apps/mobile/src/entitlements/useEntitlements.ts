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
import type { AppDataSnapshot } from '../types/navigation';
import { computeUsage } from './usage';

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

/** Release builds: no store is wired up yet, so nothing can be bought and the tier stays free. */
const notConnected: BillingProvider = {
  getTier: async () => 'free',
  purchasePremium: async () => 'free',
  restore: async () => 'free',
};

/**
 * Current tier + this month's usage. The tier is kept in app settings.
 * Debug builds use the in-memory mock billing; release builds ignore any stored tier and stay free.
 */
export function useEntitlements(data: AppDataSnapshot, isDebugBuild: boolean): Entitlements {
  const [tier, setTier] = useState<Tier>('free');
  const billingRef = useRef<BillingProvider>(notConnected);

  useEffect(() => {
    if (!isDebugBuild) {
      billingRef.current = notConnected;
      setTier('free');
      return;
    }
    let live = true;
    void getAppSetting<Tier>(TIER_KEY).then((stored) => {
      if (!live) return;
      const initial: Tier = stored === 'premium' ? 'premium' : 'free';
      billingRef.current = createMockBilling(initial);
      setTier(initial);
    });
    return () => {
      live = false;
    };
  }, [isDebugBuild]);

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

  const usage = useMemo(
    () => computeUsage(data, Date.now()),
    [data.ledgerEntries, data.personalEntries, data.personalSpaces, data.captures, data.currentUserId]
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
