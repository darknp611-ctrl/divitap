import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import nacl from 'tweetnacl';
import {
  buildMonthCloseSummary,
  canonicalParserPayloadJson,
  computeBudgetProgress,
  computeConvertedNetBalances,
  computeNextDueMs,
  convertAmountMinor,
  generateDueRecurringInstances,
  incrementMonthKey,
  parseMajorToMinorStrict,
  parseExpenseCsv,
  suggestForMerchant,
  upsertMerchantRule,
  utf8ToBytes,
  verifySignedParserConfig,
  type BudgetRule,
  type LedgerEntry,
  type MerchantRule,
  type PersonalEntryInput,
  type RecurringRule,
  type RemoteParserConfigPayload,
} from '../index';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

describe('multi-currency conversion and converted balances', () => {
  it('parses decimal strings strictly without floats and converts with BigInt rounding', () => {
    expect(parseMajorToMinorStrict('18.50')).toBe(1850);
    expect(parseMajorToMinorStrict('-4.25')).toBe(-425);
    expect(parseMajorToMinorStrict('invalid')).toBeNull();
    // 1000 EUR cents ($10.00 EUR) at 1.085000 USD/EUR => 1085 USD cents
    expect(convertAmountMinor(1000, 1_085_000, 'EUR', 'USD')).toBe(1085);
    expect(convertAmountMinor(-1000, 1_085_000, 'EUR', 'USD')).toBe(-1085);
  });

  it('preserves strict zero-sum net balances across multi-currency ledger entries', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 100_000 }),
        fc.integer({ min: 500_000, max: 2_000_000 }),
        (eurMinor, rateMicros) => {
          const shareA = Math.floor(eurMinor / 3);
          const shareB = Math.floor(eurMinor / 3);
          const shareC = eurMinor - shareA - shareB;
          const entries: LedgerEntry[] = [
            {
              id: 'e1',
              idempotencyKey: 'k1',
              kind: 'EXPENSE',
              createdBy: 'alice',
              amountMinor: eurMinor,
              currency: 'EUR',
              baseCurrency: 'USD',
              exchangeRateMicros: rateMicros,
              payers: [{ participantId: 'alice', paidMinor: eurMinor }],
              splits: [
                { participantId: 'alice', shareMinor: shareA },
                { participantId: 'bob', shareMinor: shareB },
                { participantId: 'cara', shareMinor: shareC },
              ],
              description: 'Train',
              version: 1,
              createdAtMs: 1000,
            },
          ];
          const converted = computeConvertedNetBalances(entries, 'USD');
          const sum = Object.values(converted).reduce((a, b) => a + b, 0);
          expect(sum).toBe(0);
        }
      )
    );
  });
});

describe('budgets, reimbursements, and month-end carry-forward', () => {
  it('computes budget progress and carries forward only uncleared reimbursable items', () => {
    expect(incrementMonthKey('2026-12')).toBe('2027-01');

    const budgets: BudgetRule[] = [
      { id: 'b1', spaceId: 'sp1', category: 'Food', limitMinor: 5000, currency: 'USD' },
      { id: 'b2', spaceId: 'sp1', category: 'ALL', limitMinor: 10000, currency: 'USD' },
    ];
    const entries: PersonalEntryInput[] = [
      {
        id: 'p1',
        idempotencyKey: 'pk1',
        spaceId: 'sp1',
        amountMinor: 3500,
        currency: 'USD',
        category: 'Food',
        merchant: 'Bistro',
        monthKey: '2026-12',
        isReimbursable: false,
        reimbursementStatus: 'none',
        isMonthClosing: false,
        createdAtMs: 100,
      },
      {
        id: 'p2',
        idempotencyKey: 'pk2',
        spaceId: 'sp1',
        amountMinor: 7500,
        currency: 'USD',
        category: 'Work',
        merchant: 'Flight',
        monthKey: '2026-12',
        isReimbursable: true,
        reimbursementStatus: 'awaiting_payment',
        isMonthClosing: false,
        createdAtMs: 200,
      },
      {
        id: 'p3',
        idempotencyKey: 'pk3',
        spaceId: 'sp1',
        amountMinor: 2000,
        currency: 'USD',
        category: 'Work',
        merchant: 'Cab',
        monthKey: '2026-12',
        isReimbursable: true,
        reimbursementStatus: 'reimbursed',
        isMonthClosing: false,
        createdAtMs: 300,
      },
    ];

    const progress = computeBudgetProgress(budgets, entries, '2026-12', 'sp1', 'USD');
    expect(progress[0]).toMatchObject({ spentMinor: 3500, percentUsed: 70, isOverBudget: false });
    expect(progress[1]).toMatchObject({ spentMinor: 13000, percentUsed: 130, isOverBudget: true });

    const summary = buildMonthCloseSummary(entries, 1200, '2026-12', 'sp1', 'USD');
    expect(summary.nextMonthKey).toBe('2027-01');
    expect(summary.personalSpendMinor).toBe(13000);
    expect(summary.combinedTotalMinor).toBe(14200);
    expect(summary.reimbursableAwaitingMinor).toBe(7500);
    expect(summary.reimbursedMinor).toBe(2000);
    expect(summary.carryForwardItems.map((i) => i.id)).toEqual(['p2']);
  });
});

describe('on-device merchant rules', () => {
  it('learns rules and returns category/group suggestions without auto-confirming', () => {
    let rules: MerchantRule[] = [];
    rules = upsertMerchantRule(rules, {
      id: 'mr1',
      merchant: 'Trader Joes #104',
      category: 'Food',
      defaultDecision: 'SHARED',
      targetGroupId: 'grp-home',
      nowMs: 1000,
    });
    rules = upsertMerchantRule(rules, {
      id: 'mr2',
      merchant: 'Trader Joes #212',
      category: 'Food',
      defaultDecision: 'SHARED',
      targetGroupId: 'grp-home',
      nowMs: 2000,
    });
    expect(rules).toHaveLength(1);
    expect(rules[0].hitCount).toBe(2);

    const suggestion = suggestForMerchant('TRADER JOES #999', rules);
    expect(suggestion).not.toBeNull();
    expect(suggestion?.suggestedCategory).toBe('Food');
    expect(suggestion?.suggestedDecision).toBe('SHARED');
    expect(suggestion?.suggestedGroupId).toBe('grp-home');
  });
});

describe('recurring expense scheduler', () => {
  it('clamps end-of-month dates cleanly and generates idempotent due instances', () => {
    const jan31 = Date.UTC(2026, 0, 31, 9, 0, 0);
    const nextMonth = computeNextDueMs(jan31, 'monthly');
    expect(new Date(nextMonth).toISOString().slice(0, 10)).toBe('2026-02-28');

    const rules: RecurringRule[] = [
      {
        id: 'rec-rent',
        groupId: 'grp-1',
        description: 'Monthly Internet',
        amountMinor: 6000,
        currency: 'USD',
        splitType: 'equal',
        payerId: 'alice',
        participantIds: ['alice', 'bob'],
        frequency: 'monthly',
        nextDueMs: Date.UTC(2026, 10, 1, 12, 0, 0),
        active: true,
        createdBy: 'alice',
      },
    ];

    const res = generateDueRecurringInstances(rules, Date.UTC(2026, 11, 5, 0, 0, 0));
    expect(res.dueInstances).toHaveLength(2);
    expect(res.dueInstances.map((d) => d.idempotencyKey)).toEqual([
      'recurring:rec-rent:2026-11-01',
      'recurring:rec-rent:2026-12-01',
    ]);
    expect(new Date(res.updatedRules[0].nextDueMs).toISOString().slice(0, 10)).toBe('2027-01-01');
  });
});

describe('CSV importer', () => {
  it('reads costs in the currency\'s own decimals (JPY whole yen, KWD fils)', () => {
    const csv = [
      'Date,Description,Category,Cost,Currency,Alice,Bob',
      '2026-11-20,Ramen,Food,1200,JPY,600,-600',
      '2026-11-21,Taxi,Transport,4.500,KWD,2.250,-2.250',
    ].join('\n');
    const res = parseExpenseCsv(csv);
    expect(res.warnings).toHaveLength(0);
    expect(res.expenses.map((e) => [e.amountMinor, e.currency])).toEqual([[1200, 'JPY'], [4500, 'KWD']]);
  });

  it('parses quoted CSV rows into zero-sum integer minor expenses', () => {
    const csv = [
      'Date,Description,Category,Cost,Currency,Alice,Bob,Cara',
      '2026-11-20,"Dinner, Bistro",Food & drink,45.00,USD,30.00,-15.00,-15.00',
      '2026-11-21,Train Tickets,Transportation,20.00,EUR,-10.00,10.00,0.00',
      '2026-12-01,Total balance,,0.00,USD,20.00,-5.00,-15.00',
    ].join('\n');

    const res = parseExpenseCsv(csv);
    expect(res.warnings).toHaveLength(0);
    expect(res.participantNames).toEqual(['Alice', 'Bob', 'Cara']);
    expect(res.expenses).toHaveLength(2);
    expect(res.expenses[0]).toMatchObject({
      description: 'Dinner, Bistro',
      amountMinor: 4500,
      currency: 'USD',
      payers: [{ participantId: 'Alice', paidMinor: 4500 }],
      splits: [
        { participantId: 'Alice', shareMinor: 1500 },
        { participantId: 'Bob', shareMinor: 1500 },
        { participantId: 'Cara', shareMinor: 1500 },
      ],
    });
    expect(res.expenses[1]).toMatchObject({
      description: 'Train Tickets',
      amountMinor: 2000,
      currency: 'EUR',
      payers: [{ participantId: 'Bob', paidMinor: 2000 }],
      splits: [
        { participantId: 'Alice', shareMinor: 1000 },
        { participantId: 'Bob', shareMinor: 1000 },
      ],
    });
  });
});

describe('Ed25519 signed remote parser config verification', () => {
  it('accepts valid signed configs and rejects tampered, expired, or rollback payloads', () => {
    const keypair = nacl.sign.keyPair();
    const pubHex = toHex(keypair.publicKey);
    const payload: RemoteParserConfigPayload = {
      version: 3,
      issuedAtMs: 1_000_000,
      expiresAtMs: 2_000_000,
      templates: [
        {
          id: 'tpl-1',
          packageName: 'com.google.android.apps.walletnfcrel',
          amountPattern: '(USD|\\$)\\s*([0-9]+\\.[0-9]{2})',
          merchantPattern: 'at\\s+(.+)',
        },
      ],
    };
    const sig = nacl.sign.detached(
      utf8ToBytes(canonicalParserPayloadJson(payload)),
      keypair.secretKey
    );
    const envelope = { payload, signatureHex: toHex(sig) };

    expect(verifySignedParserConfig(envelope, pubHex, 1_500_000, 2)).toEqual({
      valid: true,
      config: payload,
    });
    expect(verifySignedParserConfig(envelope, pubHex, 2_500_000, 2)).toEqual({
      valid: false,
      reason: 'expired',
    });
    expect(verifySignedParserConfig(envelope, pubHex, 1_500_000, 4)).toEqual({
      valid: false,
      reason: 'rollback_version',
    });
    expect(
      verifySignedParserConfig(
        {
          ...envelope,
          payload: { ...payload, templates: [] },
        },
        pubHex,
        1_500_000,
        2
      )
    ).toEqual({
      valid: false,
      reason: 'bad_signature',
    });
  });
});
