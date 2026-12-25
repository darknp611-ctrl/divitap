import { describe, expect, it } from 'vitest';
import { LIMITS, type CaptureRecord, type LedgerEntry } from '@divitap/core';
import { computeUsage, gateMessage, isBlocked, monthStartMs } from '../entitlements/usage';

const NOW = new Date(2026, 11, 20, 12).getTime();
const LAST_MONTH = new Date(2026, 10, 28).getTime();
const ME = 'u1';

const ledger = (o: Partial<LedgerEntry>): LedgerEntry =>
  ({
    id: 'x',
    idempotencyKey: 'k',
    kind: 'EXPENSE',
    createdBy: ME,
    amountMinor: 100,
    currency: 'USD',
    exchangeRateMicros: 1_000_000,
    payers: [],
    splits: [],
    description: '',
    version: 1,
    createdAtMs: NOW,
    ...o,
  }) as LedgerEntry;
const personal = (idempotencyKey: string, createdAtMs = NOW) =>
  ({ id: idempotencyKey, idempotencyKey, createdAtMs }) as never;
const capture = (createdAtMs: number) => ({ id: String(createdAtMs), createdAtMs }) as CaptureRecord;

describe('computeUsage', () => {
  it('counts only this month, only manual entries, and all profiles', () => {
    const usage = computeUsage(
      {
        currentUserId: ME,
        ledgerEntries: [
          ledger({ id: '1' }),
          ledger({ id: '2', createdAtMs: LAST_MONTH }),
          ledger({ id: '3', idempotencyKey: 'capture-route-a' }),
          ledger({ id: '4', targetEntryId: '1' }),
          ledger({ id: '5', createdBy: 'other' }),
          ledger({ id: '6', kind: 'SETTLEMENT' as never }),
          ledger({ id: '7', recurringRuleId: 'r' }),
        ],
        personalEntries: [personal('a'), personal('personal-capture-9'), personal('b', LAST_MONTH)],
        personalSpaces: [{}, {}, {}] as never,
        captures: [capture(NOW), capture(NOW - 1000), capture(LAST_MONTH)],
      },
      NOW
    );
    expect(usage).toEqual({ manualEntries: 2, personalProfiles: 3, captureNotifications: 2 });
  });

  it('month starts on the 1st at local midnight', () => {
    expect(monthStartMs(NOW)).toBe(new Date(2026, 11, 1).getTime());
  });
});

describe('isBlocked / gateMessage', () => {
  const usage = { manualEntries: 5, personalProfiles: 1, captureNotifications: 3 };
  it('blocks free at the limit, never premium (resources) and gates features', () => {
    expect(isBlocked('free', usage, 'manualEntries')).toBe(true);
    expect(isBlocked('free', usage, 'personalProfiles')).toBe(false);
    expect(isBlocked('free', usage, 'captureNotifications')).toBe(true);
    expect(isBlocked('premium', usage, 'manualEntries')).toBe(false);
    expect(isBlocked('free', usage, 'chartView')).toBe(true);
    expect(isBlocked('premium', usage, 'chartView')).toBe(false);
  });
  it('message quotes the real limit and promises existing data stays', () => {
    const msg = gateMessage('manualEntries', 'free', 'en');
    expect(msg).toContain(String(LIMITS.free.manualEntries));
    expect(msg).toContain('stays');
    expect(gateMessage('receiptScan', 'free', 'en')).toContain('Premium');
  });
});
