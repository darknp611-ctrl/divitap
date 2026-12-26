import { describe, expect, it } from 'vitest';
import { splitEqual, type LedgerEntry } from '@divitap/core';
import {
  computeUserSharedShareForMonth,
  createUuidV4,
  currentMonthKey,
  formatMinorPlain,
  parseMajorToMinor,
} from '../formatting';

describe('mobile money formatting and monthly personal share helpers', () => {
  it('parses major decimal strings into integer minor units without floats', () => {
    expect(parseMajorToMinor('24.50')).toBe(2450);
    expect(parseMajorToMinor('24,5')).toBe(2450);
    expect(parseMajorToMinor('100')).toBe(10000);
    expect(parseMajorToMinor('0.01')).toBe(1);
    expect(parseMajorToMinor('19.99')).toBe(1999);
    expect(parseMajorToMinor('')).toBeNull();
    expect(parseMajorToMinor('-5.00')).toBeNull();
    expect(parseMajorToMinor('12.345')).toBeNull();
    expect(parseMajorToMinor('abc')).toBeNull();
  });

  it('what a field is filled with reads back as the same amount in every language', () => {
    for (const locale of ['en', 'fr', 'de', 'es', 'pt-BR', 'id', 'hi', 'ar']) {
      expect(parseMajorToMinor(formatMinorPlain(12500, 'KWD', locale), 'KWD', locale)).toBe(12500);
    }
  });

  it('formats minor units back to major decimal string', () => {
    expect(formatMinorPlain(2450)).toBe('24.50');
    expect(formatMinorPlain(5)).toBe('0.05');
    expect(formatMinorPlain(-1234)).toBe('-12.34');
  });

  it('computes user share of non-deleted shared expenses for a month', () => {
    const decMs = Date.UTC(2026, 11, 8, 12, 0, 0);
    const novMs = Date.UTC(2026, 10, 20, 12, 0, 0);
    expect(currentMonthKey(decMs)).toBe('2026-12');

    const entries: LedgerEntry[] = [
      {
        id: 'exp-1',
        idempotencyKey: 'idem-1',
        kind: 'EXPENSE',
        createdBy: 'me',
        amountMinor: 3000,
        currency: 'USD',
        exchangeRateMicros: 1_000_000,
        splitType: 'equal',
        payers: [{ participantId: 'me', paidMinor: 3000 }],
        splits: splitEqual(3000, ['me', 'sam']),
        description: 'Dinner',
        version: 1,
        createdAtMs: decMs,
      },
      {
        id: 'exp-2',
        idempotencyKey: 'idem-2',
        kind: 'EXPENSE',
        createdBy: 'me',
        amountMinor: 1000,
        currency: 'USD',
        exchangeRateMicros: 1_000_000,
        splitType: 'equal',
        payers: [{ participantId: 'me', paidMinor: 1000 }],
        splits: splitEqual(1000, ['me', 'sam']),
        description: 'Deleted coffee',
        version: 1,
        createdAtMs: decMs,
      },
      {
        id: 'del-2',
        idempotencyKey: 'idem-del-2',
        kind: 'DELETE',
        targetEntryId: 'exp-2',
        createdBy: 'me',
        amountMinor: 0,
        currency: 'USD',
        exchangeRateMicros: 1_000_000,
        payers: [],
        splits: [],
        description: 'Deleted',
        version: 2,
        createdAtMs: decMs + 1000,
      },
      {
        id: 'exp-3',
        idempotencyKey: 'idem-3',
        kind: 'EXPENSE',
        createdBy: 'me',
        amountMinor: 2000,
        currency: 'USD',
        exchangeRateMicros: 1_000_000,
        splitType: 'equal',
        payers: [{ participantId: 'me', paidMinor: 2000 }],
        splits: splitEqual(2000, ['me', 'sam']),
        description: 'Last month',
        version: 1,
        createdAtMs: novMs,
      },
    ];

    expect(computeUserSharedShareForMonth(entries, 'me', '2026-12', 'USD')).toBe(1500);
    expect(computeUserSharedShareForMonth(entries, 'me', '2026-11', 'USD')).toBe(1000);
  });

  it('generates valid UUID v4 strings', () => {
    const id = createUuidV4();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
