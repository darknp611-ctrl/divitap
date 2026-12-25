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
