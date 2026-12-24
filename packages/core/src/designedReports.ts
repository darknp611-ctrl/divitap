import { memberSpend, monthKeyOf, spendMonths, stackMonths } from './groupCharts';
import { activeSettlements, netByCurrency, resolveEffectiveExpenses, type LedgerEntry } from './ledger';
import { isIncomeEntry, type PersonalEntryInput } from './personal';
import { monthFlows } from './personalPlan';
import { ReportWriter, type ReportDoc, type ReportTheme, type TableRow } from './reportPages';
import { escapeCsvCell, formatMinorDecimal } from './reports';

/** Every word on a report, in the reader's language. */
export interface ReportText {
  readonly total: string;
  readonly average: string;
  readonly biggest: string;
  readonly overTime: string;
  readonly where: string;
  readonly who: string;
  readonly paid: string;
  readonly share: string;
  readonly balances: string;
  readonly getsBack: string;
  readonly owes: string;
  readonly settled: string;
  readonly entries: string;
  readonly date: string;
  readonly name: string;
  readonly category: string;
  readonly paidBy: string;
  readonly amount: string;
  readonly payment: string;
  /** "{from} paid {to}" */
  readonly paidTo: string;
  readonly month: string;
  readonly earned: string;
  readonly spent: string;
  readonly left: string;
  /** Has {currency}. */
  readonly oneCurrency: string;
}

interface ReportBase {
  readonly theme: ReportTheme;
  readonly text: ReportText;
  readonly title: string;
  readonly currency: string;
  /** With a minus sign for a negative amount. */
  readonly money: (minor: number, currency: string) => string;
  readonly monthName: (monthKey: string, form: 'short' | 'long') => string;
  readonly generated: string;
}

const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** `count` months, oldest first, ending with `last`. */
function monthsUpTo(last: string, count: number): string[] {
  const [y, m] = last.split('-').map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - count + i, 1)).toISOString().slice(0, 7));
}

/** A group's whole history with charts, or null when there is nothing to report. */
export function groupReport(p: ReportBase & { readonly entries: readonly LedgerEntry[]; readonly nameOf: (id: string) => string }): ReportDoc | null {
  const { theme, text, money, currency, nameOf } = p;
  const expenses = resolveEffectiveExpenses(p.entries).filter((r) => !r.isDeleted).map((r) => r.effectiveEntry);
  const payments = activeSettlements(p.entries);
  if (expenses.length + payments.length === 0) return null;
  const inCurrency = (e: LedgerEntry) => e.currency.trim().toUpperCase() === currency.toUpperCase();
  const counted = expenses.filter(inCurrency);
  const all = [...expenses, ...payments].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const w = new ReportWriter(theme, p.title, `${dayOf(all[all.length - 1].createdAtMs)} – ${dayOf(all[0].createdAtMs)}`);

  if (counted.length > 0) {
    const total = counted.reduce((a, e) => a + e.amountMinor, 0);
    const biggest = counted.reduce((top, e) => (e.amountMinor > top.amountMinor ? e : top));
    const last = monthKeyOf(Math.max(...counted.map((e) => e.createdAtMs)));
    const { months, order } = stackMonths(spendMonths(counted, monthsUpTo(last, 12)));
    const started = months.findIndex((m) => m.totalMinor > 0);
    const yearTotal = months.reduce((a, m) => a + m.totalMinor, 0);
    w.tiles([
      { label: text.total, value: money(total, currency), color: theme.brand },
      { label: text.average, value: money(Math.round(yearTotal / (months.length - started)), currency), color: theme.paid },
      { label: text.biggest, value: money(biggest.amountMinor, currency), color: theme.share, note: biggest.description },
    ]);
    w.columns(
      text.overTime,
      order.map((c) => ({ label: c, color: theme.colorOf(c) })),
      months.map((m) => ({
        label: p.monthName(m.monthKey, 'short'),
        value: m.totalMinor > 0 ? money(m.totalMinor, currency) : '',
        parts: m.parts.map((x) => ({ minor: x.amountMinor, color: theme.colorOf(x.category) })),
      }))
    );
    const whole = stackMonths([{ monthKey: 'all', parts: spendMonths(counted, ['all'], () => 'all')[0].parts }], 6).months[0];
    w.ring(text.where, money(total, currency), whole.parts.map((x) => ({ label: x.category, minor: x.amountMinor, value: money(x.amountMinor, currency), color: theme.colorOf(x.category) })));
    w.pairs(
      text.who,
      [{ label: text.paid, color: theme.paid }, { label: text.share, color: theme.share }],
      memberSpend(counted).map((m) => ({ name: nameOf(m.id), minor: [m.paidMinor, m.shareMinor], value: [money(m.paidMinor, currency), money(m.shareMinor, currency)] }))
    );
  }

  const balances = [...netByCurrency(p.entries)].flatMap(([cur, net]) =>
    [...net].sort((a, b) => b[1] - a[1]).map(([id, minor]) => ({
      cells: [
        { t: nameOf(id), b: true },
        { t: minor > 0 ? text.getsBack : text.owes, c: minor > 0 ? theme.good : theme.bad },
        { t: money(Math.abs(minor), cur), c: minor > 0 ? theme.good : theme.bad, b: true },
      ],
    }))
  );
  if (balances.length > 0) w.table(text.balances, [{ label: text.name, part: 0.45 }, { label: '', part: 0.25 }, { label: text.amount, part: 0.3, right: true }], balances);
  else w.note(text.settled);

  const rows: TableRow[] = [];
  let month = '';
  for (const e of all) {
    const key = dayOf(e.createdAtMs).slice(0, 7);
    if (key !== month) {
      month = key;
      const sum = counted.filter((x) => dayOf(x.createdAtMs).startsWith(key)).reduce((a, x) => a + x.amountMinor, 0);
      rows.push({ head: p.monthName(key, 'long'), total: sum > 0 ? money(sum, currency) : '' });
    }
    const from = nameOf(e.payers[0]?.participantId ?? e.createdBy);
    const payment = e.kind === 'SETTLEMENT';
    const category = e.category?.trim() || 'General';
    rows.push({
      cells: [
        { t: dayOf(e.createdAtMs), c: theme.muted },
        { t: payment ? text.paidTo.replace('{from}', () => from).replace('{to}', () => nameOf(e.splits[0]?.participantId ?? '')) : e.description },
        payment ? { t: text.payment, c: theme.good, dot: theme.good } : { t: category, dot: theme.colorOf(category) },
        { t: e.payers.length > 1 ? e.payers.map((x) => nameOf(x.participantId)).join(', ') : from },
        { t: money(e.amountMinor, e.currency), b: true, ...(payment ? { c: theme.good } : {}) },
      ],
    });
  }
  w.table(
    text.entries,
    [{ label: text.date, part: 0.14 }, { label: text.name, part: 0.31 }, { label: text.category, part: 0.2 }, { label: text.paidBy, part: 0.18 }, { label: text.amount, part: 0.17, right: true }],
    rows
  );
  if (counted.length < expenses.length) w.note(text.oneCurrency.replace('{currency}', currency));
  return w.done(p.generated);
}

const inMonths = (entries: readonly PersonalEntryInput[], months: readonly string[], currency: string): PersonalEntryInput[] =>
  entries
    .filter((e) => !e.isMonthClosing && months.includes(e.monthKey) && e.currency.trim().toUpperCase() === currency.toUpperCase())
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey) || b.createdAtMs - a.createdAtMs);

/** One profile over `months`: what came in, what went out, what is left. Null when nothing happened in them. */
export function profileReport(
  p: ReportBase & { readonly entries: readonly PersonalEntryInput[]; readonly months: readonly string[]; /** A debt: what came in is what was paid off. */ readonly debt: boolean }
): ReportDoc | null {
  const { theme, text, money, currency, months } = p;
  const list = inMonths(p.entries, months, currency);
  if (list.length === 0) return null;
  const flows = monthFlows(list, months, currency);
  const sum = (key: 'earnedMinor' | 'spentMinor') => flows.reduce((a, f) => a + f[key], 0);
  const earned = sum('earnedMinor');
  const spent = sum('spentMinor');
  const sign = p.debt ? -1 : 1;
  const tone = (net: number) => (net < 0 ? theme.bad : theme.good);
  const spending = list.filter((e) => !isIncomeEntry(e));
  const { months: stacks, order } = stackMonths(
    months.map((monthKey) => {
      const by = new Map<string, number>();
      for (const e of spending) if (e.monthKey === monthKey) by.set(e.category.trim() || 'General', (by.get(e.category.trim() || 'General') ?? 0) + e.amountMinor);
      return { monthKey, parts: [...by].map(([category, amountMinor]) => ({ category, amountMinor })) };
    })
  );
  const w = new ReportWriter(theme, p.title, `${p.monthName(months[0], 'long')} – ${p.monthName(months[months.length - 1], 'long')}`);
  w.tiles([
    { label: text.earned, value: money(earned, currency), color: theme.paid },
    { label: text.spent, value: money(spent, currency), color: theme.share },
    { label: text.left, value: money(sign * (earned - spent), currency), color: p.debt ? theme.brand : tone(earned - spent) },
  ]);
  w.columns(
    text.overTime,
    [...(earned > 0 ? [{ label: text.earned, color: theme.paid }] : []), ...order.map((c) => ({ label: c, color: theme.colorOf(c) }))],
    stacks.map((m, i) => ({
      label: p.monthName(m.monthKey, 'short'),
      value: flows[i].earnedMinor || flows[i].spentMinor ? money(sign * flows[i].netMinor, currency) : '',
      parts: m.parts.map((x) => ({ minor: x.amountMinor, color: theme.colorOf(x.category) })),
      ...(earned > 0 ? { beside: { minor: flows[i].earnedMinor, color: theme.paid } } : {}),
    }))
  );
  if (spent > 0) {
    const parts = order.map((category) => ({ category, minor: stacks.reduce((a, m) => a + (m.parts.find((x) => x.category === category)?.amountMinor ?? 0), 0) })).sort((a, b) => b.minor - a.minor);
    w.ring(text.where, money(spent, currency), parts.map((x) => ({ label: x.category, minor: x.minor, value: money(x.minor, currency), color: theme.colorOf(x.category) })));
  }
  w.table(
    text.month,
    [{ label: text.month, part: 0.34 }, { label: text.earned, part: 0.22, right: true }, { label: text.spent, part: 0.22, right: true }, { label: text.left, part: 0.22, right: true }],
    [...flows].reverse().map((f) => ({
      cells: [
        { t: p.monthName(f.monthKey, 'long'), b: true },
        { t: money(f.earnedMinor, currency) },
        { t: money(f.spentMinor, currency) },
        { t: money(sign * f.netMinor, currency), b: true, ...(p.debt ? {} : { c: tone(f.netMinor) }) },
      ],
    }))
  );
  const rows: TableRow[] = [];
  let month = '';
  for (const e of list) {
    if (e.monthKey !== month) {
      month = e.monthKey;
      rows.push({ head: p.monthName(month, 'long'), total: '' });
    }
    const income = isIncomeEntry(e);
    rows.push({
      cells: [
        { t: dayOf(e.createdAtMs), c: theme.muted },
        { t: e.merchant },
        { t: e.category, dot: income ? theme.paid : theme.colorOf(e.category) },
        { t: `${income ? '+' : '-'}${money(e.amountMinor, currency)}`, b: true, c: income ? theme.good : theme.ink },
      ],
    });
  }
  w.table(text.entries, [{ label: text.date, part: 0.16 }, { label: text.name, part: 0.4 }, { label: text.category, part: 0.24 }, { label: text.amount, part: 0.2, right: true }], rows);
  return w.done(p.generated);
}

/** The same period as a spreadsheet: every entry, then one line per month. Null when there is nothing in it. */
export function profileCsv(entries: readonly PersonalEntryInput[], months: readonly string[], currency: string): string | null {
  const list = inMonths(entries, months, currency);
  if (list.length === 0) return null;
  const cur = currency.toUpperCase();
  const money = (minor: number) => `${minor < 0 ? '-' : ''}${formatMinorDecimal(Math.abs(minor), cur)}`;
  // Amounts are numbers of ours, so their minus sign must stay a minus sign; everything typed is made safe.
  const rows: string[][] = [
    ['Date', 'Type', 'Name', 'Category', 'Amount', 'Currency'],
    ...list.map((e) => [dayOf(e.createdAtMs), isIncomeEntry(e) ? 'Earned' : 'Spent', escapeCsvCell(e.merchant), escapeCsvCell(e.category), money(e.amountMinor), cur]),
    [],
    ['Month', 'Earned', 'Spent', 'Left', 'Currency'],
    ...monthFlows(list, months, currency).map((f) => [f.monthKey, money(f.earnedMinor), money(f.spentMinor), money(f.netMinor), cur]),
  ];
  return rows.map((r) => r.join(',')).join('\r\n');
}
