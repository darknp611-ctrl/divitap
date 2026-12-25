import { describe, expect, it } from 'vitest';
import { LIMITS, type CaptureRecord, type LedgerEntry } from '@divitap/core';
import { computeUsage, gateMessage, isBlocked, dayStartMs } from '../entitlements/usage';

const NOW = new Date(2026, 11, 20, 12).getTime();
const YESTERDAY = new Date(2026, 11, 19, 23, 59).getTime();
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
const capture = (id: string, createdAtMs = NOW, decision = 'UNREVIEWED') => ({ id, createdAtMs, updatedAtMs: createdAtMs, decision }) as CaptureRecord;

describe('computeUsage', () => {
  it('counts only today, only manual entries, and all profiles', () => {
    const usage = computeUsage(
      {
        currentUserId: ME,
        ledgerEntries: [
          ledger({ id: '1' }),
          ledger({ id: '2', createdAtMs: YESTERDAY }),
          ledger({ id: '3', idempotencyKey: 'capture-route-a' }),
          ledger({ id: '4', targetEntryId: '1' }),
          ledger({ id: '5', createdBy: 'other' }),
          ledger({ id: '6', kind: 'SETTLEMENT' as never }),
          ledger({ id: '7', recurringRuleId: 'r' }),
        ],
        personalEntries: [personal('a'), personal('personal-capture-9'), personal('recurring:r:2026-12-20'), personal('b', YESTERDAY)],
        personalSpaces: [{}, {}, {}] as never,
        captures: [capture('9'), capture('10'), capture('11', YESTERDAY)],
        pendingPayments: [],
        boxPersonalIds: [],
      },
      NOW
    );
    expect(usage).toEqual({ manualEntries: 2, personalProfiles: 3, captureNotifications: 2 });
  });

  it('counts what is typed on the Personal page and filed from the Item box, once each', () => {
    const usage = computeUsage(
      {
        currentUserId: ME,
        ledgerEntries: [ledger({ id: 'split-from-the-box' })],
        // Typed with a profile open (no capture has its id), filed from the box, filed from the alert.
        personalEntries: [personal('capture-route-typed'), personal('capture-route-box'), personal('capture-route-alert')],
        personalSpaces: [],
        captures: [capture('box', NOW, 'PERSONAL'), capture('alert', NOW, 'PERSONAL'), capture('undone'), capture('old', YESTERDAY, 'PERSONAL')],
        pendingPayments: [{ createdAtMs: NOW }, { createdAtMs: YESTERDAY }] as never,
        boxPersonalIds: ['box', 'undone', 'old'],
      },
      NOW
    );
    expect(usage.manualEntries).toBe(4);
  });

  it('the day starts at local midnight', () => {
    expect(dayStartMs(NOW)).toBe(new Date(2026, 11, 20).getTime());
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
