import type { Tier } from './entitlements';

/** Real Google Play Billing / Apple IAP plug in here later without touching UI. */
export interface BillingProvider {
  /** Current tier as the store reports it. */
  getTier(): Promise<Tier>;
  /** Start a purchase. Resolves with the tier after the attempt (cancel keeps the old tier). */
  purchasePremium(): Promise<Tier>;
  /** Re-read purchases from the store (reinstall, new device). */
  restore(): Promise<Tier>;
}

/** In-memory provider for tests and debug builds. Never talks to a store or charges anything. */
export function createMockBilling(initial: Tier = 'free', opts: { failPurchase?: boolean } = {}): BillingProvider {
  let tier: Tier = initial;
  return {
    getTier: async () => tier,
    purchasePremium: async () => {
      if (!opts.failPurchase) tier = 'premium';
      return tier;
    },
    restore: async () => tier,
  };
}
