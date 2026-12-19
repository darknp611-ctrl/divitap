import type { PersonalEntryInput } from '@divitap/core';

/** Months back from `monthKey` (inclusive), oldest first: ('2026-12', 3) -> 2026-10, 2026-11, 2026-12. */
export function trailingMonthKeys(monthKey: string, count: number): string[] {
  const [y, m] = monthKey.split('-').map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

export interface DayGroup<T> {
  /** UTC day as YYYY-MM-DD. */
  readonly dayKey: string;
  readonly items: T[];
}

/** Newest day first; inside a day, newest entry first. Entries keep their original objects. */
export function groupByDay<T extends Pick<PersonalEntryInput, 'createdAtMs'>>(entries: readonly T[]): DayGroup<T>[] {
  const sorted = [...entries].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const groups: DayGroup<T>[] = [];
  for (const e of sorted) {
    const dayKey = new Date(e.createdAtMs).toISOString().slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.dayKey === dayKey) last.items.push(e);
    else groups.push({ dayKey, items: [e] });
  }
  return groups;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Fri, Dec 18" from a YYYY-MM-DD key. Fixed English abbreviations keep tests and screenshots stable. */
export function dayHeading(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[wd]}, ${MONTHS[m - 1]} ${d}`;
}

/** "Oct" from "2026-10". */
export function shortMonth(monthKey: string): string {
  return MONTHS[Number(monthKey.split('-')[1]) - 1] ?? monthKey;
}

type ToneKey = 'home' | 'transport' | 'food' | 'life' | 'entertainment' | 'utilities' | 'uncategorized' | 'mint' | 'indigo' | 'coral';

const NAMED: Record<string, ToneKey> = {
  rent: 'home',
  groceries: 'food',
  food: 'food',
  dining: 'life',
  health: 'mint',
  entertainment: 'entertainment',
  subscriptions: 'indigo',
  utilities: 'utilities',
  transport: 'transport',
  shopping: 'coral',
  work: 'uncategorized',
  general: 'uncategorized',
  salary: 'mint',
  freelance: 'mint',
};
const ORDER: ToneKey[] = ['home', 'transport', 'food', 'life', 'entertainment', 'utilities', 'indigo', 'coral', 'mint'];

/** Ten distinct hues for category names: token tones plus three extras the theme supplies. */
export function categoryTone(
  name: string,
  tones: Record<string, { fill: string }>,
  extras: { mint: string; indigo: string; coral: string }
): string {
  const pick = (k: ToneKey): string => (k === 'mint' || k === 'indigo' || k === 'coral' ? extras[k] : tones[k].fill);
  const key = name.trim().toLowerCase();
  const named = NAMED[key];
  if (named) return pick(named);
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return pick(ORDER[h % ORDER.length]);
}
