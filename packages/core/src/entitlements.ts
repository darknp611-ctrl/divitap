/**
 * Free vs Premium tiers. Pure logic: no storage, no billing, no UI.
 * Captures and manual entries are counted per day by the caller (it passes the day's usage in); profiles in total.
 * Hitting a limit blocks NEW actions only; existing data is never deleted or hidden.
 */
export type Tier = 'free' | 'premium';
export type Resource = 'captureNotifications' | 'manualEntries' | 'personalProfiles';
export type Feature = 'chartView' | 'receiptScan' | 'advancedReport';

/** null means unlimited. */
export const LIMITS: Readonly<Record<Tier, Readonly<Record<Resource, number | null>>>> = {
  free: { captureNotifications: 3, manualEntries: 5, personalProfiles: 2 },
  premium: { captureNotifications: 25, manualEntries: null, personalProfiles: null },
};

const PREMIUM_FEATURES: ReadonlySet<Feature> = new Set(['chartView', 'receiptScan', 'advancedReport']);

export type Usage = Readonly<Record<Resource, number>>;

export interface UseCheck {
  readonly allowed: boolean;
  /** null when unlimited. */
  readonly limit: number | null;
  /** null when unlimited. Never negative. */
  readonly remaining: number | null;
}

export function hasFeature(tier: Tier, feature: Feature): boolean {
  return tier === 'premium' || !PREMIUM_FEATURES.has(feature);
}

/** Can the user add one more of `resource`? Unknown or negative usage counts as 0. */
export function canUse(tier: Tier, resource: Resource, usage: Usage): UseCheck {
  const limit = LIMITS[tier][resource];
  if (limit === null) return { allowed: true, limit: null, remaining: null };
  const used = Number.isFinite(usage[resource]) ? Math.max(0, Math.floor(usage[resource])) : 0;
  const remaining = Math.max(0, limit - used);
  return { allowed: remaining > 0, limit, remaining };
}

/** The ad placeholder shows only on a free user's manual-entry lockout; premium never sees it. */
export function showAdSlot(tier: Tier, usage: Usage): boolean {
  return tier === 'free' && !canUse(tier, 'manualEntries', usage).allowed;
}
