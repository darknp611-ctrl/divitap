import {
  LIMITS,
  canUse,
  hasFeature,
  type Feature,
  type Resource,
  type Tier,
  type Usage,
} from '@divitap/core';
import { fillText, t, type AppLocale, type TranslationKey } from '../i18n';
import type { AppDataSnapshot } from '../types/navigation';

export type GateKey = Resource | Feature;

const FEATURES: readonly Feature[] = ['chartView', 'receiptScan', 'advancedReport'];
export const isFeature = (key: GateKey): key is Feature => (FEATURES as readonly string[]).includes(key);

/** Entries filed from a payment carry its id. */
const CAPTURE_KEY = /^(capture-route-|personal-capture-)/;

/** Start of the local day containing `nowMs`. */
export function dayStartMs(nowMs: number): number {
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

type UsageData = Pick<
  AppDataSnapshot,
  'ledgerEntries' | 'personalEntries' | 'personalSpaces' | 'captures' | 'currentUserId' | 'pendingPayments' | 'boxPersonalIds'
>;

/**
 * Usage for the current day, from data already on the phone. The daily entries are what the person adds by hand
 * plus what they file from the Item box with Personal or Split. A payment filed from its alert does not count.
 * shortcut: an entry filed from an alert on another phone counts here too; fix by saving the source with the entry.
 */
export function computeUsage(data: UsageData, nowMs: number): Usage {
  const start = dayStartMs(nowMs);
  const manualShared = data.ledgerEntries.filter(
    (e) =>
      e.kind === 'EXPENSE' &&
      e.createdBy === data.currentUserId &&
      !e.targetEntryId &&
      !e.recurringRuleId &&
      !CAPTURE_KEY.test(e.idempotencyKey) &&
      e.createdAtMs >= start
  ).length;
  // The Personal page files a typed payment under the same kind of key, with an id that no capture has.
  const captureIds = new Set(data.captures.map((c) => c.id));
  const manualPersonal = data.personalEntries.filter(
    (e) =>
      e.createdAtMs >= start &&
      !e.idempotencyKey.startsWith('recurring:') &&
      !(CAPTURE_KEY.test(e.idempotencyKey) && captureIds.has(e.idempotencyKey.replace(CAPTURE_KEY, '')))
  ).length;
  const waiting = data.pendingPayments.filter((p) => p.createdAtMs >= start).length;
  const fromBox = new Set(data.boxPersonalIds);
  const boxPersonal = data.captures.filter((c) => c.decision === 'PERSONAL' && fromBox.has(c.id) && c.updatedAtMs >= start).length;
  return {
    manualEntries: manualShared + manualPersonal + waiting + boxPersonal,
    personalProfiles: data.personalSpaces.length,
    captureNotifications: data.captures.filter((c) => c.createdAtMs >= start).length,
  };
}

/** True when the user may NOT start this action. Existing data is never touched. */
export function isBlocked(tier: Tier, usage: Usage, key: GateKey): boolean {
  return isFeature(key) ? !hasFeature(tier, key) : !canUse(tier, key, usage).allowed;
}

const NOUN: Record<Resource, TranslationKey> = {
  captureNotifications: 'planCaptures',
  manualEntries: 'planEntries',
  personalProfiles: 'planProfiles',
};
const FEATURE_NAME: Record<Feature, TranslationKey> = {
  chartView: 'planCharts',
  receiptScan: 'planReceipt',
  advancedReport: 'planReport',
};
export const featureName = (f: Feature): TranslationKey => FEATURE_NAME[f];
export const resourceNoun = (r: Resource): TranslationKey => NOUN[r];

/** The line shown on the paywall (and in lockout banners) for the action that was blocked. */
export function gateMessage(key: GateKey, tier: Tier, locale: AppLocale): string {
  if (isFeature(key)) return fillText(t(locale, 'planPartOf'), [t(locale, FEATURE_NAME[key])]);
  return fillText(t(locale, key === 'personalProfiles' ? 'planUsedTotal' : 'planUsedToday'), [LIMITS[tier][key] ?? '', t(locale, NOUN[key])]);
}
