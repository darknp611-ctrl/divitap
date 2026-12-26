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
import { buyPremium, restorePremium, type PurchaseOutcome } from '../data/playBilling';
import { getServerTier } from '../data/serverTier';
import type { TranslationKey } from '../i18n';
import { divitapCapture, type PlayPlan } from '../native/divitapCapture';
import { reportError } from '../observability';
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
  /** What can be bought, with Google's prices; empty when Google Play has nothing to offer. */
  plans(): Promise<readonly PlayPlan[]>;
  /** Buys the plan with this `offerToken`. */
  upgrade(offerToken?: string): Promise<PurchaseResult>;
  restore(): Promise<PurchaseResult>;
}

/** Test builds never reach Google, so they show the planned prices. */
const SAMPLE_PLANS: readonly PlayPlan[] = [
  { offerToken: 'month', price: '$2.99', period: 'P1M' },
  { offerToken: 'year', price: '$30.49', period: 'P1Y' },
];

const OUTCOME_TEXT: Record<Exclude<PurchaseOutcome, 'none'>, TranslationKey> = {
  premium: 'uiYouAreOnDivitapPremium',
  pending: 'billingPending',
  signedOut: 'billingSignIn',
};

/**
 * Current tier + today's usage. Release builds buy through Google Play and use the plan the server holds for the account.
 * Debug builds use the in-memory mock billing, with its tier kept in app settings.
 */
export function useEntitlements(data: AppDataSnapshot, isDebugBuild: boolean): Entitlements {
  const [tier, setTierState] = useState<Tier>('free');
  const setTier = useCallback((next: Tier) => {
    setTierState(next);
    // The alerts are posted while the app is closed, so Android has to know the plan's number.
    divitapCapture.setDailyAlertLimit(LIMITS[next].captureNotifications ?? 1_000_000);
  }, []);
  const billingRef = useRef<BillingProvider>(createMockBilling());

  useEffect(() => {
    let live = true;
    if (!isDebugBuild) {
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
    async (action: 'purchasePremium' | 'restore', offerToken?: string): Promise<PurchaseResult> => {
      if (!isDebugBuild) {
        try {
          if (action === 'purchasePremium' && !offerToken) return { ok: false, message: 'billingNotConnected' };
          const outcome = action === 'restore' ? await restorePremium() : await buyPremium(offerToken!);
          if (outcome === 'premium') setTier('premium');
          if (outcome !== 'none') return { ok: outcome === 'premium', message: OUTCOME_TEXT[outcome] };
          return { ok: false, message: action === 'restore' ? 'billingNothing' : 'billingNotDone' };
        } catch (err) {
          reportError(err, 'billing');
          return { ok: false, message: 'billingFailed' };
        }
      }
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
      plans: async () => (isDebugBuild ? SAMPLE_PLANS : divitapCapture.getPremiumPlans()),
      upgrade: (offerToken) => run('purchasePremium', offerToken),
      restore: () => run('restore'),
    }),
    [tier, usage, run, isDebugBuild]
  );
}
