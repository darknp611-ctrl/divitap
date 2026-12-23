import type { LedgerEntry } from '@divitap/core';

export const createEntry = (over: Partial<LedgerEntry>): LedgerEntry => ({
  id: 'e1',
  idempotencyKey: 'e1',
  kind: 'EXPENSE',
  createdBy: 'a',
  amountMinor: 1_000,
  currency: 'USD',
  exchangeRateMicros: 1_000_000,
  baseCurrency: 'USD',
  payers: [{ participantId: 'a', paidMinor: 1_000 }],
  splits: [{ participantId: 'b', shareMinor: 1_000 }],
  description: 'Lunch',
  version: 1,
  createdAtMs: 1_000,
  ...over,
});
