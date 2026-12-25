import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LIMITS,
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
import type { TranslationKey } from '../i18n';
import { divitapCapture } from '../native/divitapCapture';
import type { AppDataSnapshot } from '../types/navigation';
import { computeUsage, dayStartMs } from './usage';

const TIER_KEY = 'tier';

export interface PurchaseResult {
  readonly ok: boolean;
  readonly message: TranslationKey;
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
 * Current tier + today's usage. Release builds use the plan the server holds for the account (free without one).
 * Debug builds use the in-memory mock billing, with its tier kept in app settings.
 */
export function useEntitlements(data: AppDataSnapshot, isDebugBuild: boolean): Entitlements {
  const [tier, setTierState] = useState<Tier>('free');
  const setTier = useCallback((next: Tier) => {
    setTierState(next);
    // The alerts are posted while the app is closed, so Android has to know the plan's number.
    divitapCapture.setDailyAlertLimit(LIMITS[next].captureNotifications ?? 1_000_000);
  }, []);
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
  }, [isDebugBuild, data.currentUserId, data.lastSync, setTier]);

  const run = useCallback(
    async (action: 'purchasePremium' | 'restore'): Promise<PurchaseResult> => {
      if (!isDebugBuild) return { ok: false, message: 'billingNotConnected' };
      const next = await billingRef.current[action]();
      setTier(next);
      await setAppSetting(TIER_KEY, next);
      return next === 'premium'
        ? { ok: true, message: 'uiYouAreOnDivitapPremium' }
        : { ok: false, message: action === 'restore' ? 'billingNothing' : 'billingNotDone' };
    },
    [isDebugBuild, setTier]
  );

  // Part of the key below, so the count starts again when a day begins while the app is open.
  const day = dayStartMs(Date.now());
  const { ledgerEntries, personalEntries, personalSpaces, captures, currentUserId, pendingPayments, boxPersonalIds } = data;
  const usage = useMemo(
    () => computeUsage({ ledgerEntries, personalEntries, personalSpaces, captures, currentUserId, pendingPayments, boxPersonalIds }, day),
    [day, ledgerEntries, personalEntries, personalSpaces, captures, currentUserId, pendingPayments, boxPersonalIds]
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
