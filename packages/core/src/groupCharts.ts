import type { LedgerEntry } from './ledger';
import { activeSettlements } from './ledger';

export interface SpendPart {
  readonly category: string;
  readonly amountMinor: number;
}

export interface MonthParts {
  readonly monthKey: string;
  readonly parts: readonly SpendPart[];
}

export interface MonthStack extends MonthParts {
  readonly totalMinor: number;
}

export interface MemberSpend {
  readonly id: string;
  readonly paidMinor: number;
  readonly shareMinor: number;
}

export const OTHER_CATEGORY = 'Other';

export const monthKeyOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const addTo = (map: Map<string, number>, key: string, minor: number) => map.set(key, (map.get(key) ?? 0) + minor);
const biggestFirst = (map: ReadonlyMap<string, number>): SpendPart[] =>
  [...map]
    .map(([category, amountMinor]) => ({ category, amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor || a.category.localeCompare(b.category));

/** One month cut into weeks: the 1st to the 7th, and so on. */
export function monthWeeks(monthKey: string): { readonly months: string[]; readonly keyOf: (ms: number) => string } {
  const [y, m] = monthKey.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const months = [1, 8, 15, 22, 29].filter((d) => d <= days).map((d) => `${d}-${Math.min(d + 6, days)}`);
  return { months, keyOf: (ms) => months[Math.floor((new Date(ms).getDate() - 1) / 7)] };
}

/** What a list of expenses in one currency went on, month by month (or by whatever `keyOf` returns). */
export function spendMonths(expenses: readonly LedgerEntry[], monthKeys: readonly string[], keyOf: (ms: number) => string = monthKeyOf): MonthParts[] {
  const byMonth = new Map(monthKeys.map((k) => [k, new Map<string, number>()] as const));
  for (const e of expenses) {
    const month = byMonth.get(keyOf(e.createdAtMs));
    if (month) addTo(month, e.category?.trim() || 'General', e.amountMinor);
  }
  return monthKeys.map((monthKey) => ({ monthKey, parts: biggestFirst(byMonth.get(monthKey) ?? new Map()) }));
}

/** The biggest categories of the whole period keep one order in every month; the rest become "Other". */
export function stackMonths(months: readonly MonthParts[], keep = 5): { months: MonthStack[]; order: string[] } {
  const totals = new Map<string, number>();
  for (const m of months) for (const p of m.parts) addTo(totals, p.category, p.amountMinor);
  const top = biggestFirst(totals).map((p) => p.category).filter((c) => c !== OTHER_CATEGORY).slice(0, keep);
  const order = totals.size > top.length ? [...top, OTHER_CATEGORY] : top;
  return {
    order,
    months: months.map((m) => {
      const parts = new Map<string, number>();
      for (const p of m.parts) addTo(parts, top.includes(p.category) ? p.category : OTHER_CATEGORY, p.amountMinor);
      return {
        monthKey: m.monthKey,
        totalMinor: m.parts.reduce((acc, p) => acc + p.amountMinor, 0),
        parts: order.flatMap((category) => (parts.has(category) ? [{ category, amountMinor: parts.get(category) ?? 0 }] : [])),
      };
    }),
  };
}

export function memberSpend(expenses: readonly LedgerEntry[]): MemberSpend[] {
  const paid = new Map<string, number>();
  const share = new Map<string, number>();
  for (const e of expenses) {
    for (const p of e.payers) addTo(paid, p.participantId, p.paidMinor);
    for (const s of e.splits) addTo(share, s.participantId, s.shareMinor);
  }
  return [...new Set([...paid.keys(), ...share.keys()])]
    .map((id) => ({ id, paidMinor: paid.get(id) ?? 0, shareMinor: share.get(id) ?? 0 }))
    .sort((a, b) => b.paidMinor - a.paidMinor || b.shareMinor - a.shareMinor || a.id.localeCompare(b.id));
}

/** Seven totals, Monday first. */
export function weekdaySpend(expenses: readonly LedgerEntry[]): number[] {
  const days = [0, 0, 0, 0, 0, 0, 0];
  for (const e of expenses) days[(new Date(e.createdAtMs).getDay() + 6) % 7] += e.amountMinor;
  return days;
}

/** A new phone downloads old history, which is not news. */
const NEWS_MS = 7 * 86_400_000;

/** Settlements that arrived since `known` was taken, that someone else recorded and that this person is part of. */
export function settlementNews(known: ReadonlySet<string>, entries: readonly LedgerEntry[], me: string, nowMs: number): LedgerEntry[] {
  return activeSettlements(entries).filter(
    (e) =>
      !known.has(e.id) &&
      e.createdBy !== me &&
      e.createdAtMs >= nowMs - NEWS_MS &&
      [...e.payers, ...e.splits].some((p) => p.participantId === me)
  );
}
