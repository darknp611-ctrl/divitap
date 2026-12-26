export interface CategoryShare {
  category: string;
  amountMinor: number;
  /** Whole percent; the largest share absorbs rounding so the total is always 100. */
  percent: number;
}

/** Groups personal entries by category, largest first. Integer minor units only. */
export function categoryShares(
  entries: ReadonlyArray<{ category: string; amountMinor: number; isMonthClosing?: boolean }>
): CategoryShare[] {
  const totals = new Map<string, number>();
  for (const e of entries) {
    if (e.isMonthClosing || e.amountMinor <= 0) continue;
    totals.set(e.category, (totals.get(e.category) ?? 0) + e.amountMinor);
  }
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  if (sum === 0) return [];
  const rows = [...totals.entries()]
    .map(([category, amountMinor]) => ({
      category,
      amountMinor,
      percent: Math.round((amountMinor * 100) / sum),
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
  rows[0].percent += 100 - rows.reduce((a, r) => a + r.percent, 0);
  return rows;
}
