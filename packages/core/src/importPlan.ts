import { contributionsFromNets, readCsvRecords } from './csvImport';
import { currencyExponent, parseMajorToMinorStrict } from './money';

export const MAX_IMPORT_ROWS = 2000;
/** The server takes at most this many new people in one import. */
const MAX_IMPORT_PEOPLE = 200;
const MAX_GROUP_PEOPLE = 50;
const MAX_NAME = 80;

export type ImportErrorCode = 'columns' | 'tooMany' | 'sameName' | 'name' | 'date' | 'description' | 'amount' | 'currency' | 'sum';

export interface ImportError {
  /** Line in the file, counted from 1. */
  readonly line: number;
  readonly code: ImportErrorCode;
}

export interface ImportRow {
  readonly line: number;
  readonly kind: 'EXPENSE' | 'SETTLEMENT';
  /** Empty for an opening balance. */
  readonly dateIso: string;
  readonly description: string;
  readonly category: string | null;
  readonly currency: string;
  readonly amountMinor: number;
  readonly payers: ReadonlyArray<{ readonly person: string | null; readonly paidMinor: number }>;
  readonly splits: ReadonlyArray<{ readonly person: string | null; readonly shareMinor: number }>;
  /** Balance lists only: whose balance this is, and what they owe you (negative: you owe them). */
  readonly person?: string;
  readonly net?: number;
}

export interface ImportFile {
  readonly shape: 'expenses' | 'balances';
  readonly people: ReadonlyArray<{ readonly name: string; readonly email: string | null }>;
  readonly rows: readonly ImportRow[];
  readonly errors: readonly ImportError[];
  /** null when the file has no total row. */
  readonly totalsMatch: boolean | null;
  /** Rows that change nobody's balance; they are not imported. */
  readonly noEffect: number;
  /** Rows with several payers, imported as what is still owed. */
  readonly reduced: number;
}

const key = (name: string) => name.trim().toLowerCase();
const isRealDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T12:00:00Z`).toISOString().startsWith(d);
const isDate = (d: string) => {
  try {
    return isRealDate(d);
  } catch {
    return false; // a month or day that does not exist
  }
};

/** Reads an expense export (one column per person) or a list of balances. Any error means nothing may be imported. */
export function readImportFile(text: string, fallbackCurrency: string): ImportFile {
  const records = readCsvRecords(text);
  const header = (records[0]?.cols ?? []).map((h) => h.trim());
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h.toLowerCase()));
  const refuse = (code: ImportErrorCode, line = 1): ImportFile => ({
    shape: 'expenses', people: [], rows: [], errors: [{ line, code }], totalsMatch: null, noEffect: 0, reduced: 0,
  });
  if (records.length - 1 > MAX_IMPORT_ROWS) return refuse('tooMany');

  const currencyAt = col('currency');
  const errors: ImportError[] = [];
  const rows: ImportRow[] = [];
  let noEffect = 0;
  let reduced = 0;
  const currencyOf = (cols: readonly string[]) => ((currencyAt >= 0 && cols[currencyAt]) || fallbackCurrency).toUpperCase();
  const badName = (n: string) => n.length > MAX_NAME || /https?:\/\/|www\./i.test(n);

  const descAt = col('description');
  const nameAt = col('name', 'friend', 'person');
  const balanceAt = col('balance', 'amount');
  if (descAt < 0 && nameAt >= 0 && balanceAt >= 0) {
    const emailAt = col('email');
    const people = new Map<string, { name: string; email: string | null }>();
    for (const { line, cols } of records.slice(1)) {
      const name = cols[nameAt] ?? '';
      const currency = currencyOf(cols);
      if (!name || badName(name)) errors.push({ line, code: 'name' });
      else if (!/^[A-Z]{3}$/.test(currency)) errors.push({ line, code: 'currency' });
      else {
        const net = parseMajorToMinorStrict(cols[balanceAt] ?? '', currencyExponent(currency));
        if (net === null) errors.push({ line, code: 'amount' });
        else if (net === 0) noEffect += 1;
        else {
          const person = people.get(key(name))?.name ?? name;
          people.set(key(name), { name: person, email: (emailAt >= 0 && cols[emailAt]) || people.get(key(name))?.email || null });
          const [from, to] = net > 0 ? [null, person] : [person, null];
          const amountMinor = Math.abs(net);
          rows.push({
            line, kind: 'EXPENSE', dateIso: '', description: 'Opening balance', category: null, currency, amountMinor, person, net,
            payers: [{ person: from, paidMinor: amountMinor }],
            splits: [{ person: to, shareMinor: amountMinor }],
          });
        }
      }
    }
    return { shape: 'balances', people: [...people.values()], rows, errors, totalsMatch: null, noEffect, reduced };
  }

  const dateAt = col('date');
  const costAt = col('cost', 'amount');
  const categoryAt = col('category');
  const fixed = new Set([dateAt, descAt, categoryAt, costAt, currencyAt]);
  const columns = header.map((name, at) => ({ name, at })).filter((c) => !fixed.has(c.at) && c.name);
  if (dateAt < 0 || descAt < 0 || costAt < 0 || columns.length < 2) return refuse('columns');
  if (new Set(columns.map((c) => key(c.name))).size < columns.length) return refuse('sameName');
  if (columns.some((c) => badName(c.name))) return refuse('name');

  const totals: Array<{ currency: string; nets: number[] | null }> = [];
  const running = new Map<string, number[]>();
  for (const { line, cols } of records.slice(1)) {
    const description = cols[descAt] ?? '';
    const currency = currencyOf(cols);
    const exponent = currencyExponent(currency);
    const values = columns.map((c) => (cols[c.at] ? parseMajorToMinorStrict(cols[c.at], exponent) : 0));
    const nets = values.some((v) => v === null) ? null : (values as number[]);
    if (key(description) === 'total balance') {
      totals.push({ currency, nets });
      continue;
    }
    const amount = parseMajorToMinorStrict(cols[costAt] ?? '', exponent);
    const code: ImportErrorCode | null = !description
      ? 'description'
      : !isDate(cols[dateAt] ?? '')
      ? 'date'
      : !/^[A-Z]{3}$/.test(currency)
      ? 'currency'
      : amount === null || amount <= 0 || nets === null
      ? 'amount'
      : nets.reduce((a, b) => a + b, 0) !== 0
      ? 'sum'
      : null;
    if (code || amount === null || nets === null) {
      errors.push({ line, code: code ?? 'amount' });
      continue;
    }
    const sum = running.get(currency) ?? columns.map(() => 0);
    running.set(currency, sum.map((v, i) => v + nets[i]));
    if (nets.every((n) => n === 0)) {
      noEffect += 1;
      continue;
    }
    const money = contributionsFromNets(amount, columns.map((c, i) => ({ name: c.name, netMinor: nets[i] })));
    if (money.reduced) reduced += 1;
    const category = (categoryAt >= 0 && cols[categoryAt]) || null;
    // Settling a whole group at once is exported under an ordinary category, so its fixed description counts too.
    const saysPayment = (category !== null && key(category) === 'payment') || key(description) === 'settle all balances';
    const isPayment = saysPayment && money.payers.length === 1 && money.splits.length === 1;
    rows.push({
      line,
      kind: isPayment ? 'SETTLEMENT' : 'EXPENSE',
      dateIso: cols[dateAt],
      description: description.slice(0, 500),
      category: isPayment ? null : category,
      currency,
      amountMinor: money.amountMinor,
      payers: money.payers.map((p) => ({ person: p.participantId, paidMinor: p.paidMinor })),
      splits: money.splits.map((x) => ({ person: x.participantId, shareMinor: x.shareMinor })),
    });
  }
  const totalsMatch = totals.length === 0
    ? null
    : totals.every((t) => t.nets !== null && t.nets.every((n, i) => n === (running.get(t.currency)?.[i] ?? 0)));
  return { shape: 'expenses', people: columns.map((c) => ({ name: c.name, email: null })), rows, errors, totalsMatch, noEffect, reduced };
}

/** The column that is probably the user's own, or null to ask. */
export function suggestSelf(file: ImportFile, accountName: string): string | null {
  const mine = key(accountName);
  const wanted = [mine, 'you', 'me', mine.split(/\s+/)[0]];
  for (const w of wanted) {
    const hit = file.people.find((p) => w && key(p.name) === w);
    if (hit) return hit.name;
  }
  return null;
}

export interface ImportContext {
  readonly selfId: string;
  readonly selfColumn: string | null;
  readonly homeCurrency: string;
  readonly friends: ReadonlyArray<{ readonly id: string; readonly name: string; readonly email: string | null }>;
  /** An existing group to import into; null puts three or more people in a new one. */
  readonly group: { readonly id: string; readonly currency: string; readonly members: ReadonlyArray<{ readonly id: string; readonly name: string }> } | null;
  readonly existing: ReadonlyArray<{ readonly key: string; readonly date: string; readonly amountMinor: number; readonly currency: string; readonly description: string }>;
  /** Column name to a friend or member id, or 'new'. */
  readonly picks: Readonly<Record<string, string>>;
  readonly keepLikelyRepeats: boolean;
}

export interface PlannedEntry extends ImportRow {
  readonly scope: 'group' | 'friend';
  /** Friend scope: whose balance it goes on. */
  readonly friend: string | null;
  /** What makes the row itself; `importKey` joins it with the group or friend id. */
  readonly content: string;
  readonly key: string;
  readonly baseCurrency: string | null;
}

export type ImportBlocker =
  | { readonly code: 'badRows' | 'pickSelf' | 'groupFull' | 'tooManyPeople' | 'nothingNew' }
  | { readonly code: 'pickPerson'; readonly person: string; readonly options: readonly string[] };

export interface ImportPlan {
  readonly newGroup: boolean;
  readonly matched: Readonly<Record<string, string>>;
  readonly newPeople: readonly string[];
  readonly entries: readonly PlannedEntry[];
  readonly exactRepeats: number;
  readonly likelyRepeats: number;
  readonly foreignRows: number;
  /** Empty when the import may run. */
  readonly blockers: readonly ImportBlocker[];
}

/** Same format as the paste-in import in a group, so a file imported there is recognised here. */
export function importKey(scopeId: string, content: string): string {
  return `csv-import-${scopeId}-${content}`;
}

export function planImport(file: ImportFile, ctx: ImportContext): ImportPlan {
  const stop = (code: 'badRows' | 'pickSelf'): ImportPlan => ({
    newGroup: false, matched: {}, newPeople: [], entries: [], exactRepeats: 0, likelyRepeats: 0, foreignRows: 0, blockers: [{ code }],
  });
  if (file.errors.length > 0) return stop('badRows');
  if (file.shape === 'expenses' && ctx.selfColumn === null) return stop('pickSelf');

  const others = file.people.filter((p) => file.shape === 'balances' || p.name !== ctx.selfColumn);
  const inGroup = file.shape === 'expenses' && (ctx.group !== null || others.length > 1);
  const newGroup = inGroup && ctx.group === null;
  // Members of a new group are placeholders until they accept an invitation, so there is nobody to match yet.
  const candidates: ImportContext['friends'] = newGroup
    ? []
    : ctx.group && inGroup
    ? ctx.group.members.filter((m) => m.id !== ctx.selfId).map((m) => ({ ...m, email: null }))
    : ctx.friends;

  const blockers: ImportBlocker[] = [];
  const matched: Record<string, string> = {};
  const newPeople: string[] = [];
  for (const p of others) {
    const pick = ctx.picks[p.name];
    const byEmail = p.email ? candidates.filter((c) => c.email && key(c.email) === key(p.email as string)) : [];
    const hits = byEmail.length > 0 ? byEmail : candidates.filter((c) => key(c.name) === key(p.name));
    if (pick === 'new') newPeople.push(p.name);
    else if (candidates.some((c) => c.id === pick)) matched[p.name] = pick;
    else if (hits.length > 1) blockers.push({ code: 'pickPerson', person: p.name, options: hits.map((h) => h.id) });
    else if (hits.length === 1) matched[p.name] = hits[0].id;
    else newPeople.push(p.name);
  }
  if (inGroup && (ctx.group ? ctx.group.members.length : 1) + newPeople.length > MAX_GROUP_PEOPLE) blockers.push({ code: 'groupFull' });
  else if (newPeople.length > MAX_IMPORT_PEOPLE) blockers.push({ code: 'tooManyPeople' });

  const known = new Set(ctx.existing.map((e) => e.key));
  const look = (e: { date: string; amountMinor: number; currency: string; description: string }) =>
    [e.date, e.amountMinor, e.currency, key(e.description)].join('|');
  const alike = new Set(ctx.existing.map(look));
  const base = (inGroup && ctx.group?.currency) || ctx.homeCurrency;
  const copies = new Map<string, number>();
  const entries: PlannedEntry[] = [];
  let exactRepeats = 0;
  let likelyRepeats = 0;
  let foreignRows = 0;
  for (const row of file.rows) {
    const friend = inGroup ? null : row.person ?? others[0].name;
    const scopeId = inGroup ? ctx.group?.id : matched[friend as string];
    const what = [row.dateIso || 'opening', row.description.slice(0, 200), row.net ?? row.amountMinor, row.currency].join('|');
    // Equal rows of one person's or group's file are real repeats of life, so each gets its own number.
    const counter = `${friend ?? ''}|${what}`;
    const copy = (copies.get(counter) ?? 0) + 1;
    copies.set(counter, copy);
    const content = `${what}-${copy}`;
    const rowKey = importKey(scopeId ?? 'new', content);
    if (scopeId && known.has(rowKey)) {
      exactRepeats += 1;
      continue;
    }
    if (row.dateIso && alike.has(look({ ...row, date: row.dateIso }))) {
      likelyRepeats += 1;
      if (!ctx.keepLikelyRepeats) continue;
    }
    const foreign = row.currency !== base;
    if (foreign) foreignRows += 1;
    // The file has no rate; without a base the row shows as "not converted", never as 1:1.
    entries.push({ ...row, scope: inGroup ? 'group' : 'friend', friend, content, key: rowKey, baseCurrency: foreign ? null : row.currency });
  }
  if (blockers.length === 0 && entries.length === 0) blockers.push({ code: 'nothingNew' });
  return { newGroup, matched, newPeople, entries, exactRepeats, likelyRepeats, foreignRows, blockers };
}
