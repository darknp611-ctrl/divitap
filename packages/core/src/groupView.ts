import { activeSettlements, netByCurrency, resolveEffectiveExpenses, type LedgerEntry } from './ledger';
import { escapeCsvCell, formatMinorDecimal } from './reports';

const DAY_MS = 86_400_000;
/** The server turns a balance link off after 30 days. */
const LINK_LIFE_MS = 30 * DAY_MS;
export const LINK_VISIBLE_MS = 5 * 60_000;
export const GROUP_ICON_COUNT = 12;

const localDay = (ms: number, offsetMinutes = new Date(ms).getTimezoneOffset()) =>
  new Date(ms - offsetMinutes * 60_000).toISOString().slice(0, 10);

/** Expenses and settlements of one group, then who gets back or owes what. Null when there is no active expense. */
export function groupExpensesCsv(
  entries: readonly LedgerEntry[],
  memberIds: readonly string[],
  nameOf: (participantId: string) => string,
  offsetMinutes?: number
): string | null {
  const expenses = resolveEffectiveExpenses(entries).filter((r) => !r.isDeleted).map((r) => r.effectiveEntry);
  if (expenses.length === 0) return null;
  const items = [
    ...expenses.map((e) => ({ e, type: 'Expense' })),
    ...activeSettlements(entries).map((e) => ({ e, type: 'Settlement' })),
  ].sort((a, b) => a.e.createdAtMs - b.e.createdAtMs);
  // People who left still have a share in older expenses.
  const people = [...new Set([...memberIds, ...items.flatMap(({ e }) => [...e.payers, ...e.splits].map((x) => x.participantId))])];

  const rows: string[][] = [
    ['Date', 'Type', 'Description', 'Category', 'Paid by', 'Amount', 'Currency', ...people.map((id) => `${nameOf(id)} share`)],
  ];
  for (const { e, type } of items) {
    const currency = e.currency.trim().toUpperCase();
    const money = (minor: number) => formatMinorDecimal(minor, currency);
    rows.push([
      localDay(e.createdAtMs, offsetMinutes),
      type,
      e.description,
      e.category ?? '',
      e.payers.map((p) => (e.payers.length > 1 ? `${nameOf(p.participantId)} ${money(p.paidMinor)}` : nameOf(p.participantId))).join('; '),
      money(e.amountMinor),
      currency,
      ...people.map((id) => {
        const share = e.splits.filter((s) => s.participantId === id);
        return share.length > 0 ? money(share.reduce((acc, s) => acc + s.shareMinor, 0)) : '';
      }),
    ]);
  }
  rows.push([], ['Balances', 'Person', 'Status', 'Amount', 'Currency']);
  for (const [currency, net] of netByCurrency(entries)) {
    for (const id of people) {
      const minor = net.get(id) ?? 0;
      if (minor !== 0) rows.push(['', nameOf(id), minor > 0 ? 'gets back' : 'owes', formatMinorDecimal(Math.abs(minor), currency), currency]);
    }
  }
  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

/** "<group-name>-expenses-YYYY-MM-DD.csv", with only letters, digits and dashes from the name. */
export function csvFileName(groupName: string, day: Date): string {
  const slug = groupName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
    .replace(/^-|-$/g, '');
  return `${[...slug].slice(0, 60).join('') || 'group'}-expenses-${localDay(day.getTime())}.csv`;
}

/** Whether I get money back from an expense or borrowed in it. Paid by me for myself counts as lent; null when I have no part. */
export function expenseSide(entry: Pick<LedgerEntry, 'payers' | 'splits'>, myIds: ReadonlySet<string>): 'lent' | 'borrowed' | null {
  const paid = entry.payers.reduce((acc, p) => acc + (myIds.has(p.participantId) ? p.paidMinor : 0), 0);
  const share = entry.splits.reduce((acc, s) => acc + (myIds.has(s.participantId) ? s.shareMinor : 0), 0);
  if (paid === 0 && share === 0) return null;
  return paid >= share ? 'lent' : 'borrowed';
}

/** The newest link of a group that the server still answers, so tapping again never makes a second one. */
export function reusableLink<T extends { readonly groupId: string | null; readonly revokedAtMs: number | null; readonly createdAtMs: number }>(
  links: readonly T[],
  groupId: string,
  nowMs: number
): T | null {
  return (
    links
      .filter((l) => l.groupId === groupId && l.revokedAtMs === null && l.createdAtMs + LINK_LIFE_MS > nowMs)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)[0] ?? null
  );
}

export function linkVisible(shownAtMs: number | null, nowMs: number): boolean {
  return shownAtMs !== null && nowMs < shownAtMs + LINK_VISIBLE_MS;
}

export function cleanGroupName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  return name.length > 0 && name.length <= 80 ? name : null;
}

/** A letter or an icon can carry a colour, a number into the palette. Without one the group's name decides. */
export type GroupLogo = { readonly kind: 'icon'; readonly index: number; readonly color?: number } | { readonly kind: 'letter'; readonly color: number } | { readonly kind: 'photo'; readonly path: string };

/** Any member can write this field, so only an app icon or a photo in this group's own folder is accepted. */
export function parseGroupLogo(groupId: string, value: string | null | undefined): GroupLogo | null {
  const icon = /^icon:(\d{1,2})(?::(\d))?$/.exec(value ?? '');
  if (icon) return Number(icon[1]) < GROUP_ICON_COUNT ? { kind: 'icon', index: Number(icon[1]), color: icon[2] === undefined ? undefined : Number(icon[2]) } : null;
  const letter = /^letter:(\d)$/.exec(value ?? '');
  if (letter) return { kind: 'letter', color: Number(letter[1]) };
  return value && value.startsWith(`${groupId}/`) && /^g\d\.jpg$/.test(value.slice(groupId.length + 1)) ? { kind: 'photo', path: value } : null;
}

/** What is saved for an icon, or for the letter when `icon` is null. */
export function groupMark(icon: number | null, color: number): string {
  return icon === null ? `letter:${color}` : `icon:${icon}:${color}`;
}

/** Ten names in turn: a new name makes every phone load the new picture. */
export function nextGroupPhotoPath(groupId: string, current: string | null): string {
  const now = /\/g(\d)\.jpg$/.exec(current ?? '');
  return `${groupId}/g${now ? (Number(now[1]) + 1) % 10 : 0}.jpg`;
}

/** Codes that start with the text come first, then names that contain it. */
export function searchCurrencies<T extends { readonly code: string; readonly label: string }>(all: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  const byCode = all.filter((c) => c.code.toLowerCase().startsWith(q));
  return [...byCode, ...all.filter((c) => !byCode.includes(c) && c.label.toLowerCase().includes(q))];
}

/** What Android's back does once no sheet is open. `tab` is null on a full screen such as the first-run guide. */
export function backAction(at: { readonly depth: number; readonly tab: string | null; readonly detailOpen: boolean }): 'pop' | 'closeDetail' | 'home' | 'exit' {
  if (at.depth > 1) return 'pop';
  if (at.tab && at.detailOpen) return 'closeDetail';
  return at.tab && at.tab !== 'home' ? 'home' : 'exit';
}

/** A member can be recorded by account or by membership. Picks the id among `recorded` that is this person, else their usual one. */
export function recordedId(personId: string, members: readonly { readonly id: string; readonly userId: string | null }[], recorded: readonly (string | undefined)[]): string {
  return recorded.find((r) => r !== undefined && (r === personId || members.some((m) => m.id === r && m.userId === personId))) ?? personId;
}

/** Parts of a "YYYY-MM-DD" day; null means any. */
export interface DayFilter {
  readonly year: string | null;
  readonly month: string | null;
  readonly day: string | null;
}

export function matchesDay(ymd: string, f: DayFilter): boolean {
  const [year, month, day] = ymd.split('-');
  return (f.year === null || f.year === year) && (f.month === null || f.month === month) && (f.day === null || f.day === day);
}

/** What can still be picked: newest year first, months of that year, and days once a month is picked. */
export function dayChoices(ymds: readonly string[], f: DayFilter): { years: string[]; months: string[]; days: string[] } {
  const parts = (i: number, within: DayFilter) => [...new Set(ymds.filter((d) => matchesDay(d, within)).map((d) => d.split('-')[i]))].sort();
  return {
    years: parts(0, { year: null, month: null, day: null }).reverse(),
    months: parts(1, { year: f.year, month: null, day: null }),
    days: f.month === null ? [] : parts(2, { ...f, day: null }),
  };
}

const plain = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Every typed word has to be somewhere in the text. */
export function matchesSearch(text: string, query: string): boolean {
  const all = plain(text);
  return plain(query).split(/\s+/).every((word) => all.includes(word));
}
