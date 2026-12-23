import { describe, expect, it } from 'vitest';
import {
  formatRateMicros,
  parseExpenseCsv,
  parseRateToMicros,
  classifySyncError,
  computeConvertedNetBalances,
  computeNetBalances,
  computeNextDueMs,
  computePairwiseLedger,
  convertAmountMinor,
  generateDueRecurringInstances,
  generateReimbursementCsv,
  generateReimbursementPdf,
  listUnconvertedCurrencies,
  MAX_REJECTIONS,
  parseTotalOnlyReceiptText,
  reconcileOutboxItem,
  resolveEffectiveExpenses,
  splitPercent,
  suggestCategory,
  upsertMerchantRule,
  type LedgerEntry,
  type OutboxMutation,
  type PersonalEntryInput,
} from '../index';

const entry = (over: Partial<LedgerEntry>): LedgerEntry => ({
  id: 'e1',
  idempotencyKey: over.id ?? 'e1',
  kind: 'EXPENSE',
  createdBy: 'a',
  amountMinor: 10_000,
  currency: 'EUR',
  baseCurrency: 'CAD',
  exchangeRateMicros: 1_500_000,
  payers: [{ participantId: 'a', paidMinor: 10_000 }],
  splits: [{ participantId: 'b', shareMinor: 10_000 }],
  description: 'x',
  version: 1,
  createdAtMs: 1_000,
  ...over,
});
const settlement = (over: Partial<LedgerEntry> = {}) =>
  entry({
    id: 's1',
    kind: 'SETTLEMENT',
    exchangeRateMicros: 1_000_000,
    baseCurrency: null,
    payers: [{ participantId: 'b', paidMinor: 10_000 }],
    splits: [{ participantId: 'a', shareMinor: 10_000 }],
    createdAtMs: 2_000,
    ...over,
  });

describe('conversion between currencies with different decimals (H-04)', () => {
  it.each([
    [10_000, 6_700, 'JPY', 'USD', 6_700], // JPY 10,000 at 0.0067 = $67.00
    [1_000, 3_250_000, 'KWD', 'USD', 325], // KWD 1.000 at 3.25 = $3.25
    [6_700, 149_253_731, 'USD', 'JPY', 10_000],
    [500, 1_000_000, 'JPY', 'USD', 50_000], // a 1:1 rate still needs the decimal shift
    [1_000, 1_085_000, 'EUR', 'USD', 1_085],
  ])('%i minor at %i micros, %s to %s', (minor, micros, from, to, expected) => {
    expect(convertAmountMinor(minor, micros, from, to)).toBe(expected);
    expect(convertAmountMinor(-minor, micros, from, to)).toBe(-expected);
  });
});

describe('converted balances (H-06, H-07)', () => {
  it('a debt settled in its own currency is zero in every currency', () => {
    for (const target of ['EUR', 'CAD', 'USD']) {
      expect(computeConvertedNetBalances([entry({}), settlement()], target)).toEqual({});
      expect(listUnconvertedCurrencies([entry({}), settlement()], target)).toEqual([]);
    }
  });

  it('converts what is still owed at the newest rate', () => {
    const later = entry({ id: 'e2', exchangeRateMicros: 1_600_000, createdAtMs: 3_000 });
    expect(computeConvertedNetBalances([entry({}), settlement(), later], 'CAD')).toEqual({ a: 16_000, b: -16_000 });
  });

  it('names a currency it cannot convert instead of dropping it silently', () => {
    expect(computeConvertedNetBalances([entry({})], 'USD')).toEqual({});
    expect(listUnconvertedCurrencies([entry({})], 'USD')).toEqual(['EUR']);
    const known = entry({ id: 'e9', baseCurrency: 'USD', exchangeRateMicros: 1_100_000 });
    expect(computeConvertedNetBalances([entry({})], 'USD', [known])).toEqual({ a: 11_000, b: -11_000 });
  });

  it('treats an old untouched 1:1 rate on a foreign entry as no rate', () => {
    expect(listUnconvertedCurrencies([entry({ baseCurrency: null, exchangeRateMicros: 1_000_000 })], 'CAD')).toEqual(['EUR']);
  });

  it('agrees with the one-to-one view', () => {
    const view = (target: string, entries: LedgerEntry[]) => computePairwiseLedger(entries, new Set(['a']), new Set(['b']), target);
    expect(view('CAD', [entry({}), settlement()])).toMatchObject({ netMinor: 0, unconverted: [] });
    expect(view('CAD', [entry({})]).netMinor).toBe(15_000);
    expect(view('USD', [entry({})])).toMatchObject({ netMinor: 0, unconverted: ['EUR'] });
    expect(view('USD', [entry({})]).items).toHaveLength(1);
  });
});

describe('ledger changes', () => {
  it('a deleted settlement stops counting (L-19)', () => {
    const del = entry({ id: 'd1', kind: 'DELETE', targetEntryId: 's1', amountMinor: 0, payers: [], splits: [], createdAtMs: 3_000 });
    expect(computeNetBalances([entry({}), settlement(), del], 'EUR')).toEqual({ a: 10_000, b: -10_000 });
  });

  it('an edit keeps the day of the expense, and a slow phone clock does not lose it (M-17, L-19)', () => {
    const edit = entry({ id: 'e2', kind: 'EDIT', targetEntryId: 'e1', description: 'fixed', version: 2, createdAtMs: 500 });
    const [r] = resolveEffectiveExpenses([edit, entry({})]);
    expect(r.effectiveEntry).toMatchObject({ description: 'fixed', createdAtMs: 1_000 });
  });
});

describe('recurring rules', () => {
  const day = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
  const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

  it('a monthly rule from the 31st returns to the 31st (L-01)', () => {
    const feb = computeNextDueMs(day('2027-01-31'), 'monthly', 31);
    expect(isoDay(feb)).toBe('2027-02-28');
    expect(isoDay(computeNextDueMs(feb, 'monthly', 31))).toBe('2027-03-31');
  });

  it('keeps uneven shares and the rate on every repeat (H-08, H-05)', () => {
    const shares = [{ participantId: 'a', shareMinor: 700 }, { participantId: 'b', shareMinor: 300 }];
    const { dueInstances } = generateDueRecurringInstances(
      [{ id: 'r', description: 'Rent', amountMinor: 1_000, currency: 'EUR', splitType: 'exact', payerId: 'a', participantIds: ['a', 'b'], frequency: 'monthly', nextDueMs: day('2027-01-31'), anchorDay: 31, active: true, createdBy: 'a', shares, exchangeRateMicros: 1_500_000, baseCurrency: 'CAD' }],
      day('2027-03-31')
    );
    expect(dueInstances.map((d) => isoDay(d.dueAtMs))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(dueInstances.every((d) => d.shares === shares && d.exchangeRateMicros === 1_500_000 && d.baseCurrency === 'CAD')).toBe(true);
  });
});

describe('upload refusals (M-07)', () => {
  const item: OutboxMutation = { id: 'o', idempotencyKey: 'k', entityType: 'group', entityId: 'g', expectedVersion: 0, payload: {}, status: 'PENDING', attempts: 0, createdAtMs: 0, updatedAtMs: 0 };
  const repeat = (code: string | undefined, times: number) => {
    let current = item;
    for (let i = 0; i < times; i++) current = reconcileOutboxItem(current, classifySyncError(code, 'no'), i);
    return current.status;
  };
  it('a row the server keeps refusing is handed to the user', () => {
    expect(repeat('42501', MAX_REJECTIONS - 1)).toBe('PENDING');
    expect(repeat('42501', MAX_REJECTIONS)).toBe('FAILED');
    expect(repeat('PGRST204', MAX_REJECTIONS)).toBe('FAILED');
  });
  it('being offline never gives up', () => {
    expect(repeat(undefined, MAX_REJECTIONS * 5)).toBe('PENDING');
  });
});

describe('receipts (M-13)', () => {
  it.each([
    ['TOTAL $1,234.56', 123_456],
    ['TOTAL €1.234,56', 123_456],
    ["TOTAL 1'234.56 EUR", 123_456],
    ['TOTAL $45.00', 4_500],
    ['TOTAL 45.00', 4_500],
    ['TOTAL $12,345,678.90', 1_234_567_890],
  ])('%s', (line, minor) => {
    const result = parseTotalOnlyReceiptText(`Corner Shop\n${line}`, { fallbackCurrency: 'USD' });
    expect(result.ok && result.capture.amountMinor).toBe(minor);
  });
});

describe('reports (M-16, L-02)', () => {
  const item = (i: number, merchant = 'Taxi'): PersonalEntryInput => ({ id: `p${i}`, idempotencyKey: `p${i}`, spaceId: 's', amountMinor: 1_000, currency: 'USD', category: 'Travel', merchant, monthKey: '2026-12', isReimbursable: true, reimbursementStatus: 'none', isMonthClosing: false, createdAtMs: 1_000 });
  it('totals every item, also those that do not fit on the page', () => {
    const { pdfContent } = generateReimbursementPdf(Array.from({ length: 40 }, (_, i) => item(i)), '2026-12', 'Sam');
    expect(pdfContent).toContain('400.00 USD');
    expect(pdfContent).toContain('5 more items not shown');
  });
  it('a merchant name cannot become a spreadsheet formula', () => {
    expect(generateReimbursementCsv([item(1, '=1+1')], '2026-12').csv).toContain("'=1+1");
  });
});

describe('small rules', () => {
  it('"rent" is matched as a word (L-13)', () => {
    expect(suggestCategory('Current Electronics')).not.toBe('Rent');
    expect(suggestCategory('Parent Shop')).not.toBe('Rent');
    expect(suggestCategory('December rent')).toBe('Rent');
    expect(suggestCategory("McDonald's 123")).toBe('Dining');
  });
  it('a repeated person in a percent split is refused, also at 0% (L-11)', () => {
    expect(() => splitPercent(100, [{ participantId: 'a', basisPoints: 10_000 }, { participantId: 'a', basisPoints: 0 }])).toThrow();
  });
  it('sharing keeps the learned category (L-09)', () => {
    const [learned] = upsertMerchantRule([], { id: '1', merchant: 'Cafe', category: 'Food', defaultDecision: 'PERSONAL', nowMs: 1 });
    expect(upsertMerchantRule([learned], { id: '2', merchant: 'Cafe', defaultDecision: 'SHARED', nowMs: 2 })[0].category).toBe('Food');
  });
});

describe('CSV dates and typed rates', () => {
  it('skips a row with an unreadable date instead of dating it today', () => {
    const res = parseExpenseCsv('Date,Description,Cost,Currency,A,B\n25/13/2026,Lunch,10.00,USD,5.00,-5.00\n2026-12-01,Tea,4.00,USD,2.00,-2.00');
    expect(res.expenses.map((e) => e.description)).toEqual(['Tea']);
    expect(res.warnings[0]).toContain('unreadable date');
  });

  it('reads a typed rate exactly and writes it back the same', () => {
    expect(['1.1', '1,085', '0.0067', '150'].map(parseRateToMicros)).toEqual([1_100_000, 1_085_000, 6_700, 150_000_000]);
    expect(['', '0', '1.2.3', '-1', '1.1234567', 'abc'].map(parseRateToMicros)).toEqual([null, null, null, null, null, null]);
    expect(formatRateMicros(1_085_000)).toBe('1.085');
    expect(formatRateMicros(150_000_000)).toBe('150');
  });
});
