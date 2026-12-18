import type { CaptureRecord } from './capture';
import type { LedgerEntry } from './ledger';
import { resolveEffectiveExpenses } from './ledger';
import { isIncomeEntry, type PersonalEntryInput } from './personal';
import type { RecurringRule } from './recurring';

export interface CategorySpendPoint {
  readonly category: string;
  readonly amountMinor: number;
  readonly percentOfTotal: number;
  readonly currency: string;
}

export interface MonthlySpendPoint {
  readonly monthKey: string;
  readonly personalMinor: number;
  readonly sharedShareMinor: number;
  readonly totalMinor: number;
  readonly currency: string;
}

export interface DetectedSubscription {
  readonly normalizedMerchant: string;
  readonly displayName: string;
  readonly typicalAmountMinor: number;
  readonly currency: string;
  readonly intervalDays: number;
  readonly cadence: 'weekly' | 'monthly' | 'yearly';
  readonly monthlyEquivalentMinor: number;
  readonly source: 'recurring_rule' | 'detected_pattern';
  readonly occurrences: number;
}

export interface DigestSummary {
  readonly generatedAtMs: number;
  readonly captureCount: number;
  readonly totalsByCurrency: ReadonlyArray<{ readonly currency: string; readonly totalMinor: number }>;
  readonly merchants: readonly string[];
}

function monthKeyFromMs(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Aggregates personal spend and user's shared expense shares by category for a month & currency.
 */
export function computeCategoryBreakdown(
  personalEntries: readonly PersonalEntryInput[],
  ledgerEntries: readonly LedgerEntry[],
  userId: string,
  monthKey: string,
  currency: string
): CategorySpendPoint[] {
  const normalizedCurrency = currency.trim().toUpperCase();
  const byCategory = new Map<string, number>();

  for (const e of personalEntries) {
    if (e.isMonthClosing || isIncomeEntry(e) || e.monthKey !== monthKey) continue;
    if (e.currency.trim().toUpperCase() !== normalizedCurrency) continue;
    const cat = e.category.trim() || 'General';
    byCategory.set(cat, (byCategory.get(cat) ?? 0) + e.amountMinor);
  }

  let sharedMonthMinor = 0;
  for (const resolved of resolveEffectiveExpenses(ledgerEntries)) {
    if (resolved.isDeleted) continue;
    const e = resolved.effectiveEntry;
    if (e.currency.trim().toUpperCase() !== normalizedCurrency) continue;
    if (monthKeyFromMs(e.createdAtMs) !== monthKey) continue;
    const share = e.splits.find((s) => s.participantId === userId);
    if (share && share.shareMinor > 0) {
      sharedMonthMinor += share.shareMinor;
    }
  }
  if (sharedMonthMinor > 0) {
    byCategory.set('Shared Splits', (byCategory.get('Shared Splits') ?? 0) + sharedMonthMinor);
  }

  const grandTotal = Array.from(byCategory.values()).reduce((a, b) => a + b, 0);
  if (grandTotal <= 0) return [];

  return Array.from(byCategory.entries())
    .map(([category, amountMinor]) => ({
      category,
      amountMinor,
      percentOfTotal: Math.floor((amountMinor * 100) / grandTotal),
      currency: normalizedCurrency,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor || a.category.localeCompare(b.category));
}

/**
 * Computes monthly spend trend points sorted chronologically across supplied monthKeys.
 */
export function computeMonthlySpendSeries(
  personalEntries: readonly PersonalEntryInput[],
  ledgerEntries: readonly LedgerEntry[],
  userId: string,
  monthKeys: readonly string[],
  currency: string
): MonthlySpendPoint[] {
  const normalizedCurrency = currency.trim().toUpperCase();
  return monthKeys.map((monthKey) => {
    const personalMinor = personalEntries
      .filter(
        (e) =>
          !e.isMonthClosing &&
          !isIncomeEntry(e) &&
          e.monthKey === monthKey &&
          e.currency.trim().toUpperCase() === normalizedCurrency
      )
      .reduce((acc, e) => acc + e.amountMinor, 0);

    let sharedShareMinor = 0;
    for (const resolved of resolveEffectiveExpenses(ledgerEntries)) {
      if (resolved.isDeleted) continue;
      const e = resolved.effectiveEntry;
      if (e.currency.trim().toUpperCase() !== normalizedCurrency) continue;
      if (monthKeyFromMs(e.createdAtMs) !== monthKey) continue;
      const share = e.splits.find((s) => s.participantId === userId);
      if (share) sharedShareMinor += share.shareMinor;
    }

    return {
      monthKey,
      personalMinor,
      sharedShareMinor,
      totalMinor: personalMinor + sharedShareMinor,
      currency: normalizedCurrency,
    };
  });
}

function normalizeMerchantForSub(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/#\d+/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Identifies repeating subscriptions from recurring rules and repeated personal merchant charges.
 */
export function detectSubscriptions(
  personalEntries: readonly PersonalEntryInput[],
  recurringRules: readonly RecurringRule[]
): DetectedSubscription[] {
  const subs: DetectedSubscription[] = [];
  const seenKeys = new Set<string>();

  for (const rule of recurringRules) {
    if (!rule.active) continue;
    const norm = normalizeMerchantForSub(rule.description);
    if (!norm) continue;
    seenKeys.add(`${norm}:${rule.currency.toUpperCase()}`);

    const monthlyEquivalentMinor =
      rule.frequency === 'weekly'
        ? Math.floor((rule.amountMinor * 52) / 12)
        : rule.frequency === 'biweekly'
          ? Math.floor((rule.amountMinor * 26) / 12)
          : rule.frequency === 'yearly'
            ? Math.floor(rule.amountMinor / 12)
            : rule.amountMinor;

    const cadence =
      rule.frequency === 'weekly' || rule.frequency === 'biweekly'
        ? 'weekly'
        : rule.frequency === 'yearly'
          ? 'yearly'
          : 'monthly';

    subs.push({
      normalizedMerchant: norm,
      displayName: rule.description,
      typicalAmountMinor: rule.amountMinor,
      currency: rule.currency.toUpperCase(),
      intervalDays: cadence === 'weekly' ? 7 : cadence === 'yearly' ? 365 : 30,
      cadence,
      monthlyEquivalentMinor,
      source: 'recurring_rule',
      occurrences: 1,
    });
  }

  const groups = new Map<string, PersonalEntryInput[]>();
  for (const entry of personalEntries) {
    if (entry.isMonthClosing || isIncomeEntry(entry)) continue;
    const norm = normalizeMerchantForSub(entry.merchant);
    if (!norm) continue;
    const key = `${norm}:${entry.currency.toUpperCase()}`;
    if (seenKeys.has(key)) continue;
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }

  for (const [key, list] of groups.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.createdAtMs - b.createdAtMs);
    const latest = sorted[sorted.length - 1];
    const spanDays = Math.max(
      1,
      Math.round((latest.createdAtMs - sorted[0].createdAtMs) / (24 * 60 * 60 * 1000))
    );
    const avgGapDays = Math.round(spanDays / (sorted.length - 1));
    if (avgGapDays < 5 || avgGapDays > 400) continue;

    const cadence: DetectedSubscription['cadence'] =
      avgGapDays <= 10 ? 'weekly' : avgGapDays >= 300 ? 'yearly' : 'monthly';
    const monthlyEquivalentMinor =
      cadence === 'weekly'
        ? Math.floor((latest.amountMinor * 52) / 12)
        : cadence === 'yearly'
          ? Math.floor(latest.amountMinor / 12)
          : latest.amountMinor;

    subs.push({
      normalizedMerchant: key.split(':')[0],
      displayName: latest.merchant,
      typicalAmountMinor: latest.amountMinor,
      currency: latest.currency.toUpperCase(),
      intervalDays: avgGapDays,
      cadence,
      monthlyEquivalentMinor,
      source: 'detected_pattern',
      occurrences: sorted.length,
    });
  }

  return subs.sort(
    (a, b) => b.monthlyEquivalentMinor - a.monthlyEquivalentMinor || a.displayName.localeCompare(b.displayName)
  );
}

/**
 * Builds an on-device daily digest summary from unreviewed captures within the digest window.
 */
export function buildDigestSummary(
  captures: readonly CaptureRecord[],
  nowMs: number,
  windowHours = 24
): DigestSummary {
  const cutoff = nowMs - windowHours * 60 * 60 * 1000;
  const unreviewed = captures.filter(
    (c) => c.decision === 'UNREVIEWED' && c.createdAtMs >= cutoff
  );

  const byCurrency = new Map<string, number>();
  const merchants: string[] = [];
  for (const c of unreviewed) {
    const cur = c.currency.toUpperCase();
    byCurrency.set(cur, (byCurrency.get(cur) ?? 0) + c.amountMinor);
    if (!merchants.includes(c.merchant)) {
      merchants.push(c.merchant);
    }
  }

  return {
    generatedAtMs: nowMs,
    captureCount: unreviewed.length,
    totalsByCurrency: Array.from(byCurrency.entries())
      .map(([currency, totalMinor]) => ({ currency, totalMinor }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
    merchants,
  };
}
