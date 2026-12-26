import { type CaptureRecord, type LedgerEntry } from '@divitap/core';

export function buildSampleCaptures(currency: string): CaptureRecord[] {
  const now = Date.now();
  return [
    {
      id: 'sample-cap-1',
      fingerprint: 'sample-1',
      sourcePackage: 'com.samsung.android.spay',
      amountMinor: 1840,
      currency,
      merchant: 'Blue Bottle Coffee',
      cardLast4: '4821',
      status: 'POSTED',
      decision: 'UNREVIEWED',
      linkedCaptureId: null,
      confidence: 0.96,
      createdAtMs: now - 180_000,
      updatedAtMs: now - 180_000,
    },
    {
      id: 'sample-cap-2',
      fingerprint: 'sample-2',
      sourcePackage: 'com.google.android.apps.walletnfcrel',
      amountMinor: 6420,
      currency,
      merchant: 'Trader Joes',
      cardLast4: '4821',
      status: 'PENDING',
      decision: 'UNREVIEWED',
      linkedCaptureId: null,
      needsDetails: true,
      confidence: 0.72,
      createdAtMs: now - 3_600_000,
      updatedAtMs: now - 3_600_000,
    },
  ];
}

export function buildSampleLedgerEntries(userId: string, currency: string): LedgerEntry[] {
  const now = Date.now();
  return [
    {
      id: 'sample-exp-1',
      idempotencyKey: 'sample-exp-1',
      kind: 'EXPENSE',
      groupId: 'sample-grp-1',
      friendLinkId: null,
      createdBy: userId,
      amountMinor: 9600,
      currency,
      exchangeRateMicros: 1_000_000,
      splitType: 'equal',
      payers: [{ participantId: userId, paidMinor: 9600 }],
      splits: [
        { participantId: userId, shareMinor: 4800 },
        { participantId: 'sample-friend-1', shareMinor: 4800 },
      ],
      description: 'Groceries & Dinner',
      version: 1,
      createdAtMs: now - 7_200_000,
    },
    {
      id: 'sample-exp-2',
      idempotencyKey: 'sample-exp-2',
      kind: 'EXPENSE',
      groupId: null,
      friendLinkId: 'sample-friend-2',
      createdBy: 'sample-friend-2',
      amountMinor: 3200,
      currency,
      exchangeRateMicros: 1_000_000,
      splitType: 'equal',
      payers: [{ participantId: 'sample-friend-2', paidMinor: 3200 }],
      splits: [
        { participantId: userId, shareMinor: 1600 },
        { participantId: 'sample-friend-2', shareMinor: 1600 },
      ],
      description: 'Cinema Tickets',
      version: 1,
      createdAtMs: now - 86_400_000,
    },
  ];
}

export const SIM_PREFIX = 'sim-';
