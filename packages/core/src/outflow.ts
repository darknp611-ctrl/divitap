import { isIncomeEntry, type PersonalEntryInput } from './personal';

export interface CategoryReportRow {
  readonly category: string;
  readonly amountMinor: number;
  readonly count: number;
  /** Whole percent; the largest row absorbs rounding so rows add to 100. */
  readonly percent: number;
}

export interface SpendingReport {
  readonly totalMinor: number;
  readonly categories: readonly CategoryReportRow[];
  readonly largestCategory: string | null;
  readonly avgPerCategoryMinor: number;
  readonly topMerchants: ReadonlyArray<{ readonly merchant: string; readonly amountMinor: number }>;
}

function spendOf(entries: readonly PersonalEntryInput[], monthKey: string, currency: string) {
  const cur = currency.trim().toUpperCase();
  return entries.filter(
    (e) => e.monthKey === monthKey && !e.isMonthClosing && !isIncomeEntry(e) && e.currency.trim().toUpperCase() === cur
  );
}

/** True monthly outflow: expenses only. Callers pass entries of routed, non-debt profiles. */
export function monthlyOutflowMinor(entries: readonly PersonalEntryInput[], monthKey: string, currency: string): number {
  return spendOf(entries, monthKey, currency).reduce((a, e) => a + e.amountMinor, 0);
}

export function spendingReport(entries: readonly PersonalEntryInput[], monthKey: string, currency: string): SpendingReport {
  const rows = spendOf(entries, monthKey, currency);
  const byCat = new Map<string, { amountMinor: number; count: number }>();
  const byMerchant = new Map<string, number>();
  for (const e of rows) {
    const c = byCat.get(e.category) ?? { amountMinor: 0, count: 0 };
    byCat.set(e.category, { amountMinor: c.amountMinor + e.amountMinor, count: c.count + 1 });
    byMerchant.set(e.merchant, (byMerchant.get(e.merchant) ?? 0) + e.amountMinor);
  }
  const totalMinor = rows.reduce((a, e) => a + e.amountMinor, 0);
  const categories = [...byCat.entries()]
    .map(([category, v]) => ({ category, ...v, percent: totalMinor > 0 ? Math.round((v.amountMinor * 100) / totalMinor) : 0 }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
  if (categories.length > 0) {
    const drift = 100 - categories.reduce((a, r) => a + r.percent, 0);
    categories[0] = { ...categories[0], percent: categories[0].percent + drift };
  }
  return {
    totalMinor,
    categories,
    largestCategory: categories[0]?.category ?? null,
    avgPerCategoryMinor: categories.length ? Math.floor(totalMinor / categories.length) : 0,
    topMerchants: [...byMerchant.entries()]
      .map(([merchant, amountMinor]) => ({ merchant, amountMinor }))
      .sort((a, b) => b.amountMinor - a.amountMinor)
      .slice(0, 3),
  };
}
