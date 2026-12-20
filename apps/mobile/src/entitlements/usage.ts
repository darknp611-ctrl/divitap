import {
  LIMITS,
  canUse,
  hasFeature,
  type Feature,
  type Resource,
  type Tier,
  type Usage,
} from '@divitap/core';
import type { AppDataSnapshot } from '../types/navigation';

export type GateKey = Resource | Feature;

const FEATURES: readonly Feature[] = ['chartView', 'receiptScan', 'advancedReport'];
export const isFeature = (key: GateKey): key is Feature => (FEATURES as readonly string[]).includes(key);

/** Entries made by a capture route or a recurring rule are not "manual". */
const CAPTURE_KEY = /^(capture-route-|personal-capture-)/;

/** Start of the local calendar month containing `nowMs`. */
export function monthStartMs(nowMs: number): number {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

type UsageData = Pick<
  AppDataSnapshot,
  'ledgerEntries' | 'personalEntries' | 'personalSpaces' | 'captures' | 'currentUserId'
>;

/**
 * Usage for the current calendar month, from data already on the phone.
 * shortcut: a shared expense confirmed from a capture through the Add Expense form counts as manual
 * (its entry carries no capture marker); fix by tagging that entry's idempotency key.
 */
export function computeUsage(data: UsageData, nowMs: number): Usage {
  const start = monthStartMs(nowMs);
  const manualShared = data.ledgerEntries.filter(
    (e) =>
      e.kind === 'EXPENSE' &&
      e.createdBy === data.currentUserId &&
      !e.targetEntryId &&
      !e.recurringRuleId &&
      !CAPTURE_KEY.test(e.idempotencyKey) &&
      e.createdAtMs >= start
  ).length;
  const manualPersonal = data.personalEntries.filter(
    (e) => !CAPTURE_KEY.test(e.idempotencyKey) && e.createdAtMs >= start
  ).length;
  return {
    manualEntries: manualShared + manualPersonal,
    personalProfiles: data.personalSpaces.length,
    captureNotifications: data.captures.filter((c) => c.createdAtMs >= start).length,
  };
}

/** True when the user may NOT start this action. Existing data is never touched. */
export function isBlocked(tier: Tier, usage: Usage, key: GateKey): boolean {
  return isFeature(key) ? !hasFeature(tier, key) : !canUse(tier, key, usage).allowed;
}

const NOUN: Record<Resource, string> = {
  captureNotifications: 'captured payments',
  manualEntries: 'manual entries',
  personalProfiles: 'personal profiles',
};
const FEATURE_NAME: Record<Feature, string> = {
  chartView: 'Chart view',
  receiptScan: 'Receipt scan',
  advancedReport: 'Advanced report',
};
export const featureName = (f: Feature): string => FEATURE_NAME[f];
export const resourceNoun = (r: Resource): string => NOUN[r];

/** The line shown on the paywall (and in lockout banners) for the action that was blocked. */
export function gateMessage(key: GateKey, tier: Tier): string {
  if (isFeature(key)) return `${FEATURE_NAME[key]} is part of DiviTap Premium.`;
  const limit = LIMITS[tier][key];
  const per = key === 'personalProfiles' ? '' : ' this month';
  return `You have used all ${limit} ${NOUN[key]}${per} on the Free plan. Everything you already added stays.`;
}
