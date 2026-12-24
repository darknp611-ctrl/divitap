import { describe, expect, it } from 'vitest';
import {
  computeNetBalances,
  dueAfter,
  groupReport,
  monthFlows,
  monthWeeks,
  personalRuleFor,
  profileCsv,
  profileReport,
  blockingParent,
  replaceSettlement,
  sortForUpload,
  resolveRoot,
  spendMonths,
  type LedgerEntry,
  type PersonalEntryInput,
  type PersonalRecurring,
  type ReportText,
  type ReportTheme,
} from '../index';

const DAY = 86_400_000;
const at = Date.UTC(2026, 11, 10, 12);
const paid = (id: string, over: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id, idempotencyKey: id, kind: 'SETTLEMENT', groupId: 'g', friendLinkId: null, createdBy: 'a', amountMinor: 2000, currency: 'CAD', exchangeRateMicros: 1_000_000,
  splitType: 'exact', payers: [{ participantId: 'a', paidMinor: 2000 }], splits: [{ participantId: 'b', shareMinor: 2000 }], description: 'Cash', version: 1, createdAtMs: at, ...over,
});
const spent = (id: string, over: Partial<LedgerEntry> = {}): LedgerEntry =>
  paid(id, { kind: 'EXPENSE', description: `Item ${id}`, category: 'Food', splits: [{ participantId: 'a', shareMinor: 1000 }, { participantId: 'b', shareMinor: 1000 }], ...over });
const note = (id: string, kind: LedgerEntry['kind'], target: string): LedgerEntry =>
  paid(id, { kind, targetEntryId: target, amountMinor: 0, payers: [], splits: [], createdAtMs: at + 1 });

describe('a recorded payment can be opened', () => {
  it('follows its dispute and its undo', () => {
    expect(resolveRoot([paid('s')], 's')).toMatchObject({ rootId: 's', isDeleted: false, isDisputed: false });
    expect(resolveRoot([paid('s'), note('d', 'DISPUTE_OPEN', 's')], 's')?.isDisputed).toBe(true);
    expect(resolveRoot([paid('s'), note('d', 'DISPUTE_OPEN', 's'), { ...note('r', 'DISPUTE_RESOLVE', 's'), createdAtMs: at + 2 }], 's')?.isDisputed).toBe(false);
    expect(resolveRoot([paid('s'), note('x', 'DELETE', 's')], 's')?.isDeleted).toBe(true);
    expect(resolveRoot([spent('e')], 'e')?.effectiveEntry.kind).toBe('EXPENSE');
    expect(resolveRoot([paid('s')], 'nope')).toBeUndefined();
  });

  it('a dispute on a payment never changes a balance', () => {
    const base = [spent('e'), paid('s', { payers: [{ participantId: 'b', paidMinor: 1000 }], splits: [{ participantId: 'a', shareMinor: 1000 }], amountMinor: 1000 })];
    expect(computeNetBalances([...base, note('d', 'DISPUTE_OPEN', 's')], 'CAD')).toEqual(computeNetBalances(base, 'CAD'));
  });

  it('a correction removes the old payment, keeps its day, and counts only the new amount', () => {
    const old = paid('s');
    const next = paid('s2', { amountMinor: 500, payers: [{ participantId: 'a', paidMinor: 500 }], splits: [{ participantId: 'b', shareMinor: 500 }], createdAtMs: at + 5 * DAY });
    const rows = replaceSettlement(old, next, { deleteId: 'del', deleteKey: 'k', nowMs: at + 5 * DAY });
    expect(rows.map((r) => [r.kind, r.targetEntryId ?? null, r.createdAtMs])).toEqual([['DELETE', 's', at + 5 * DAY], ['SETTLEMENT', null, at]]);
    expect(computeNetBalances([old, ...rows], 'CAD')).toEqual({ a: 500, b: -500 });
    // Uploaded the other way round, a refused correction would leave everyone else without the payment.
    const queue = rows.map((r) => ({
      id: r.id, idempotencyKey: r.id, entityType: 'ledger_entry' as const, entityId: r.id, expectedVersion: 0, payload: r, status: 'PENDING' as const, attempts: 0, createdAtMs: r.createdAtMs, updatedAtMs: 0,
    }));
    expect(sortForUpload(queue).map((q) => q.entityId)).toEqual([rows[1].id, 'del']);
    expect(blockingParent(queue[0], [queue[0], { ...queue[1], status: 'FAILED' }])?.reason).toBe('failed');
  });
});

const entry = (id: string, over: Partial<PersonalEntryInput> = {}): PersonalEntryInput => ({
  id, idempotencyKey: id, spaceId: 'p', amountMinor: 1000, currency: 'CAD', category: 'Food', merchant: `Shop ${id}`, monthKey: '2026-12', isReimbursable: false,
  reimbursementStatus: 'none', isMonthClosing: false, createdAtMs: at, ...over,
});

describe('earned minus spent', () => {
  it('per month, in one currency, without month-closing rows', () => {
    const rows = [entry('1'), entry('2', { kind: 'income', amountMinor: 5000 }), entry('3', { currency: 'USD' }), entry('4', { isMonthClosing: true }), entry('5', { monthKey: '2026-11' })];
    expect(monthFlows(rows, ['2026-11', '2026-12'], 'cad')).toEqual([
      { monthKey: '2026-11', earnedMinor: 0, spentMinor: 1000, netMinor: -1000 },
      { monthKey: '2026-12', earnedMinor: 5000, spentMinor: 1000, netMinor: 4000 },
    ]);
  });
});

describe('recurring personal payments', () => {
  const rule: PersonalRecurring = { id: 'r1', spaceId: 'p', sourceEntryId: 'e1', kind: 'expense', category: 'Subscriptions', merchant: 'Netflix', amountMinor: 1699, currency: 'CAD', frequency: 'monthly', nextDueMs: 0, anchorDay: 31 };

  it('making an old payment recurring starts with the next date, never with a pile of past ones', () => {
    expect(dueAfter(Date.UTC(2026, 9, 31, 12), 'monthly', at)).toBe(Date.UTC(2026, 11, 31, 12));
    expect(dueAfter(at, 'weekly', at)).toBe(at + 7 * DAY);
  });

  it('is found from the payment it started with and from every one it made', () => {
    expect(personalRuleFor(entry('e1'), [rule])?.id).toBe('r1');
    expect(personalRuleFor(entry('x', { idempotencyKey: 'recurring:r1:2026-12-31' }), [rule])?.id).toBe('r1');
    expect(personalRuleFor(entry('x', { idempotencyKey: 'recurring:r10:2026-12-31' }), [rule])).toBeUndefined();
  });
});

describe('one month in weeks', () => {
  it('covers every day once and adds up to the month', () => {
    const local = (d: number) => new Date(2026, 1, d, 12).getTime();
    const { months, keyOf } = monthWeeks('2026-02');
    expect(months).toEqual(['1-7', '8-14', '15-21', '22-28']);
    expect(monthWeeks('2026-12').months[4]).toBe('29-31');
    const list = [spent('a', { createdAtMs: local(7) }), spent('b', { createdAtMs: local(8) }), spent('c', { createdAtMs: local(28) })];
    expect(spendMonths(list, months, keyOf).map((w) => w.parts.reduce((s, p) => s + p.amountMinor, 0))).toEqual([2000, 2000, 0, 2000]);
  });
});

const theme: ReportTheme = { ink: '#111111', muted: '#666666', line: '#dddddd', soft: '#f3f5f9', card: '#ffffff', brand: '#2F5BFF', onBrand: '#ffffff', good: '#0a7d3c', bad: '#c0263b', paid: '#34D399', share: '#6366F1', colorOf: () => '#14B8A6' };
const text = new Proxy({}, { get: (_t, k) => String(k) }) as ReportText;
const money = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;
const base = { theme, text, money, monthName: (k: string) => k, generated: '2026-12-24' };
const words = (doc: { pages: ReadonlyArray<ReadonlyArray<{ op: string; t?: string }>> }) => doc.pages.flat().flatMap((o) => (o.op === 'text' ? [o.t ?? ''] : []));

describe('designed reports', () => {
  it('a group report lists every expense and payment once, over as many pages as it takes', () => {
    const entries = [...Array.from({ length: 120 }, (_, i) => spent(`e${i}`, { description: `Row-${i}-`, createdAtMs: at - i * DAY })), paid('s'), spent('gone', { description: 'Gone' }), note('del', 'DELETE', 'gone')];
    const doc = groupReport({ ...base, title: 'Home', entries, currency: 'CAD', nameOf: (id) => id.toUpperCase() });
    const all = words(doc!);
    // Table text only: the tile for the biggest expense names one of them again.
    const cells = doc!.pages.flat().flatMap((o) => (o.op === 'text' && o.s === 9 ? [o.t] : []));
    for (let i = 0; i < 120; i++) expect(cells.filter((w) => w === `Row-${i}-`)).toHaveLength(1);
    expect(all).not.toContain('Gone');
    expect(all).toContain('CAD 2400.00');
    expect(doc!.pages.length).toBeGreaterThan(3);
    expect(all).toContain(`1 / ${doc!.pages.length}`);
    // Nothing is drawn outside the paper.
    for (const o of doc!.pages.flat()) {
      expect(o.y).toBeLessThanOrEqual(doc!.h);
      if (o.op === 'rect') expect(o.x >= 0 && o.x + o.w <= doc!.w + 0.01 && o.w >= 0 && o.h >= 0).toBe(true);
    }
    expect(groupReport({ ...base, title: 'Empty', entries: [], currency: 'CAD', nameOf: (id) => id })).toBeNull();
  });

  it('a profile report shows earned, spent and what is left', () => {
    const doc = profileReport({ ...base, title: 'Personal', entries: [entry('1'), entry('2', { kind: 'income', amountMinor: 5000, category: 'Salary' })], months: ['2026-11', '2026-12'], currency: 'CAD', debt: false });
    const all = words(doc!);
    expect(all).toEqual(expect.arrayContaining(['CAD 50.00', 'CAD 10.00', 'CAD 40.00', 'Shop 1', 'Shop 2']));
    expect(profileReport({ ...base, title: 'P', entries: [], months: ['2026-12'], currency: 'CAD', debt: false })).toBeNull();
  });

  it('the profile spreadsheet has a sign on what left and cannot run a formula', () => {
    const csv = profileCsv([entry('1', { merchant: '=1+1' }), entry('2', { kind: 'income', amountMinor: 5000, merchant: 'Pay' })], ['2026-12'], 'CAD');
    expect(csv).toContain("'=1+1");
    expect(csv).toContain('2026-12-10,Earned,Pay,Food,50.00,CAD');
    expect(csv).toContain('2026-12,50.00,10.00,40.00,CAD');
    expect(profileCsv([], ['2026-12'], 'CAD')).toBeNull();
  });
});
