import { describe, expect, it } from 'vitest';
import {
  buildDigestSummary,
  computeCategoryBreakdown,
  computeMonthlySpendSeries,
  detectSubscriptions,
  generateReimbursementCsv,
  generateReimbursementPdf,
  type CaptureRecord,
  type LedgerEntry,
  type PersonalEntryInput,
  type RecurringRule,
} from '../index';

const samplePersonal: PersonalEntryInput[] = [
  {
    id: 'p1',
    idempotencyKey: 'k1',
    spaceId: 'sp1',
    amountMinor: 1599,
    currency: 'USD',
    category: 'Work',
    merchant: 'CloudHost Pro #12',
    monthKey: '2026-11',
    isReimbursable: true,
    reimbursementStatus: 'reimbursed',
    isMonthClosing: false,
    createdAtMs: Date.UTC(2026, 10, 5, 12, 0, 0),
  },
  {
    id: 'p2',
    idempotencyKey: 'k2',
    spaceId: 'sp1',
    amountMinor: 1599,
    currency: 'USD',
    category: 'Work',
    merchant: 'CloudHost Pro #13',
    monthKey: '2026-12',
    isReimbursable: true,
    reimbursementStatus: 'awaiting_payment',
    isMonthClosing: false,
    createdAtMs: Date.UTC(2026, 11, 5, 12, 0, 0),
  },
  {
    id: 'p3',
    idempotencyKey: 'k3',
    spaceId: 'sp1',
    amountMinor: 2401,
    currency: 'USD',
    category: 'Food',
    merchant: 'Bakery',
    monthKey: '2026-12',
    isReimbursable: false,
    reimbursementStatus: 'none',
    isMonthClosing: false,
    createdAtMs: Date.UTC(2026, 11, 6, 12, 0, 0),
  },
];

const sampleLedger: LedgerEntry[] = [
  {
    id: 'l1',
    idempotencyKey: 'lk1',
    kind: 'EXPENSE',
    groupId: 'g1',
    createdBy: 'u1',
    amountMinor: 2000,
    currency: 'USD',
    exchangeRateMicros: 1_000_000,
    splitType: 'equal',
    payers: [{ participantId: 'u1', paidMinor: 2000 }],
    splits: [
      { participantId: 'u1', shareMinor: 1000 },
      { participantId: 'u2', shareMinor: 1000 },
    ],
    description: 'Dinner',
    version: 1,
    createdAtMs: Date.UTC(2026, 11, 7, 12, 0, 0),
  },
];

describe('Phase 4 insights, subscriptions, and digest batching', () => {
  it('computes category breakdown and monthly spend trends cleanly in integer minor units', () => {
    const breakdown = computeCategoryBreakdown(samplePersonal, sampleLedger, 'u1', '2026-12', 'USD');
    expect(breakdown.map((b) => [b.category, b.amountMinor])).toEqual([
      ['Food', 2401],
      ['Work', 1599],
      ['Shared Splits', 1000],
    ]);

    const series = computeMonthlySpendSeries(
      samplePersonal,
      sampleLedger,
      'u1',
      ['2026-11', '2026-12'],
      'USD'
    );
    expect(series).toEqual([
      { monthKey: '2026-11', personalMinor: 1599, sharedShareMinor: 0, totalMinor: 1599, currency: 'USD' },
      { monthKey: '2026-12', personalMinor: 4000, sharedShareMinor: 1000, totalMinor: 5000, currency: 'USD' },
    ]);
  });

  it('detects repeating personal charges and active recurring rules as subscriptions', () => {
    const rules: RecurringRule[] = [
      {
        id: 'r1',
        groupId: 'g1',
        description: 'Home Fiber',
        amountMinor: 5000,
        currency: 'USD',
        splitType: 'equal',
        payerId: 'u1',
        participantIds: ['u1', 'u2'],
        frequency: 'monthly',
        nextDueMs: Date.UTC(2026, 11, 20),
        active: true,
        createdBy: 'u1',
      },
    ];
    const subs = detectSubscriptions(samplePersonal, rules);
    expect(subs.map((s) => s.displayName)).toEqual(['Home Fiber', 'CloudHost Pro #13']);
    expect(subs[0].monthlyEquivalentMinor).toBe(5000);
    expect(subs[1].cadence).toBe('monthly');
    expect(subs[1].occurrences).toBe(2);
  });

  it('aggregates unreviewed captures into an on-device daily digest summary', () => {
    const now = 2_000_000_000;
    const captures: CaptureRecord[] = [
      {
        id: 'c1',
        fingerprint: 'f1',
        sourcePackage: 'com.google.android.apps.walletnfcrel',
        amountMinor: 1200,
        currency: 'USD',
        merchant: 'Cafe',
        cardLast4: '1111',
        status: 'POSTED',
        decision: 'UNREVIEWED',
        linkedCaptureId: null,
        confidence: 0.9,
        createdAtMs: now - 60_000,
        updatedAtMs: now - 60_000,
      },
      {
        id: 'c2',
        fingerprint: 'f2',
        sourcePackage: 'com.google.android.apps.walletnfcrel',
        amountMinor: 800,
        currency: 'USD',
        merchant: 'Transit',
        cardLast4: '1111',
        status: 'POSTED',
        decision: 'PERSONAL',
        linkedCaptureId: null,
        confidence: 0.9,
        createdAtMs: now - 30_000,
        updatedAtMs: now - 30_000,
      },
    ];
    const digest = buildDigestSummary(captures, now, 24);
    expect(digest.captureCount).toBe(1);
    expect(digest.totalsByCurrency).toEqual([{ currency: 'USD', totalMinor: 1200 }]);
    expect(digest.merchants).toEqual(['Cafe']);
  });
});

describe('Phase 4 employer reimbursement CSV and PDF reports', () => {
  it('exports valid RFC-4180 CSV and PDF 1.4 documents for reimbursable items', () => {
    const csvRes = generateReimbursementCsv(samplePersonal, '2026-12', 'awaiting_payment');
    expect(csvRes.itemCount).toBe(1);
    expect(csvRes.totalsByCurrency).toEqual({ USD: 1599 });
    expect(csvRes.csv).toContain('CloudHost Pro #13,Work,awaiting_payment,15.99,USD');
    expect(csvRes.csv).toContain('TOTAL REIMBURSABLE,,,15.99,USD');

    const pdfRes = generateReimbursementPdf(samplePersonal, '2026-12', 'Alice Demo');
    expect(pdfRes.itemCount).toBe(1);
    expect(pdfRes.pdfContent.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfRes.pdfContent).toContain('DiviTap Employer Reimbursement Report - 2026-12');
    expect(pdfRes.pdfContent).toContain('TOTAL \\(USD\\): 15.99 USD');
    expect(pdfRes.pdfContent.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('places the decimal point by currency: JPY has none, KWD has three', () => {
    const base = samplePersonal.find((e) => e.isReimbursable)!;
    const entries = [
      { ...base, id: 'jpy', amountMinor: 1200, currency: 'JPY', reimbursementStatus: 'awaiting_payment' as const },
      { ...base, id: 'kwd', amountMinor: 1250, currency: 'KWD', reimbursementStatus: 'awaiting_payment' as const },
    ];
    const csv = generateReimbursementCsv(entries, base.monthKey).csv;
    expect(csv).toContain(',1200,JPY');
    expect(csv).toContain(',1.250,KWD');
    expect(generateReimbursementPdf(entries, base.monthKey, 'A').pdfContent).toContain('TOTAL \\(JPY\\): 1200 JPY');
  });
});
