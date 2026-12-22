import { describe, expect, it } from 'vitest';
import corpusData from '../../../../tests/fixtures/notifications/corpus.json';
import {
  DEFAULT_WALLET_ALLOWLIST,
  applyUserDecision,
  ingestCapture,
  parseNotification,
  type CaptureRecord,
  type CaptureStatus,
} from '../capture';

interface Fixture {
  id: string;
  synthetic: boolean;
  packageName: string;
  language: string;
  title: string;
  text: string;
  timestampMs: number;
  expected: {
    shouldCapture: boolean;
    amountMinor?: number;
    currency?: string;
    merchant?: string;
    cardLast4?: string | null;
    status?: CaptureStatus;
    reason?: string;
  };
}

const corpus = corpusData as {
  fixtures: Fixture[];
};

describe('notification parser fixture corpus', () => {
  it.each(corpus.fixtures.map((f) => [f.id, f] as const))('%s', (_id, f) => {
    const res = parseNotification(f, new Set<string>([...DEFAULT_WALLET_ALLOWLIST, 'com.android.shell']));
    if (!f.expected.shouldCapture) {
      expect(res).toEqual({ shouldCapture: false, reason: f.expected.reason });
    } else {
      const { amountMinor, currency, merchant, cardLast4 = null, status } = f.expected;
      expect(res).toMatchObject({ shouldCapture: true, capture: { amountMinor, currency, merchant, cardLast4, status } });
    }
  });

  it('merges a repeat that falls just after a 15-minute boundary', () => {
    const at = (timestampMs: number) => {
      const res = parseNotification({ packageName: 'com.android.shell', title: 'Google Wallet', text: 'Paid $5.00 at Cafe', timestampMs }, new Set(['com.android.shell']));
      if (!res.shouldCapture) throw new Error('not captured');
      return res.capture;
    };
    const boundary = 15 * 60_000 * 100;
    const once = ingestCapture([], at(boundary - 1_000), 'a');
    expect(ingestCapture(once, at(boundary + 1_000), 'b')).toHaveLength(1);
    expect(ingestCapture(once, at(boundary + 15 * 60_000), 'c')).toHaveLength(2);
  });

  it('achieves >= 95% accuracy and zero false positives on negative samples', () => {
    const allowlist = new Set<string>([...DEFAULT_WALLET_ALLOWLIST, 'com.android.shell']);
    let passed = 0;
    let negativeCount = 0;
    let falsePositives = 0;

    for (const f of corpus.fixtures) {
      expect(f.synthetic).toBe(true);
      const res = parseNotification(
        {
          packageName: f.packageName,
          title: f.title,
          text: f.text,
          timestampMs: f.timestampMs,
        },
        allowlist
      );

      if (!f.expected.shouldCapture) {
        negativeCount++;
        if (res.shouldCapture) {
          falsePositives++;
        } else {
          passed++;
        }
      } else if (res.shouldCapture) {
        const c = res.capture;
        const fieldsMatch =
          c.amountMinor === f.expected.amountMinor &&
          c.currency === f.expected.currency &&
          c.merchant === f.expected.merchant &&
          c.cardLast4 === f.expected.cardLast4 &&
          c.status === f.expected.status;
        if (fieldsMatch) passed++;

        // Ensure raw notification text is never retained on parsed output
        const serialized = JSON.stringify(c);
        expect(serialized).not.toContain(f.text);
      }
    }

    const accuracy = passed / corpus.fixtures.length;
    expect(negativeCount).toBeGreaterThanOrEqual(8);
    expect(falsePositives).toBe(0);
    expect(accuracy).toBeGreaterThanOrEqual(0.95);
    expect(passed).toBe(corpus.fixtures.length);
  });
});

describe('capture state machine and dedup', () => {
  it('updates pending capture to posted instead of creating a duplicate', () => {
    const pendingRes = parseNotification({
      packageName: 'com.google.android.apps.walletnfcrel',
      title: 'Google Wallet',
      text: 'Pending charge of $15.75 at Blue Bottle Coffee (Card 1122)',
      timestampMs: 1_765_160_100_000,
    });
    const postedRes = parseNotification({
      packageName: 'com.google.android.apps.walletnfcrel',
      title: 'Google Wallet',
      text: 'Paid $15.75 at Blue Bottle Coffee with Visa •••• 1122',
      timestampMs: 1_765_160_400_000,
    });

    expect(pendingRes.shouldCapture).toBe(true);
    expect(postedRes.shouldCapture).toBe(true);
    if (!pendingRes.shouldCapture || !postedRes.shouldCapture) return;

    let records: CaptureRecord[] = [];
    records = ingestCapture(records, pendingRes.capture, 'cap-1');
    records = ingestCapture(records, postedRes.capture, 'cap-2');

    expect(records).toHaveLength(1);
    expect(records[0].status).toBe('POSTED');
    expect(records[0].id).toBe('cap-1');
  });

  it('keeps two identical coffees separated beyond the dedup window', () => {
    const first = parseNotification({
      packageName: 'com.google.android.apps.walletnfcrel',
      title: 'Google Wallet',
      text: 'Paid $5.25 at Starbucks with Visa •••• 4821',
      timestampMs: 1_765_160_000_000,
    });
    const second = parseNotification({
      packageName: 'com.google.android.apps.walletnfcrel',
      title: 'Google Wallet',
      text: 'Paid $5.25 at Starbucks with Visa •••• 4821',
      timestampMs: 1_765_160_000_000 + 25 * 60 * 1000,
    });

    expect(first.shouldCapture).toBe(true);
    expect(second.shouldCapture).toBe(true);
    if (!first.shouldCapture || !second.shouldCapture) return;

    let records: CaptureRecord[] = [];
    records = ingestCapture(records, first.capture, 'cap-1');
    records = ingestCapture(records, second.capture, 'cap-2');

    expect(records).toHaveLength(2);
    expect(records.map((r) => r.id)).toEqual(['cap-1', 'cap-2']);
  });

  it('links refunds to matching original captures and tracks user quick actions', () => {
    const purchase = parseNotification({
      packageName: 'com.google.android.apps.walletnfcrel',
      title: 'Google Wallet',
      text: 'Paid $24.00 at Uniqlo with Visa •••• 4821',
      timestampMs: 1_765_160_000_000,
    });
    const refund = parseNotification({
      packageName: 'com.google.android.apps.walletnfcrel',
      title: 'Google Wallet',
      text: 'Refund of $24.00 from Uniqlo (Card •••• 4821)',
      timestampMs: 1_765_167_200_000,
    });

    expect(purchase.shouldCapture).toBe(true);
    expect(refund.shouldCapture).toBe(true);
    if (!purchase.shouldCapture || !refund.shouldCapture) return;

    let records: CaptureRecord[] = [];
    records = ingestCapture(records, purchase.capture, 'cap-1');
    records = ingestCapture(records, refund.capture, 'cap-2');
    records = applyUserDecision(records, 'cap-1', 'PERSONAL', 1_765_168_000_000);

    expect(records).toHaveLength(2);
    expect(records[1].status).toBe('REFUNDED');
    expect(records[1].linkedCaptureId).toBe('cap-1');
    expect(records[0].decision).toBe('PERSONAL');
  });

  it('parses real Samsung Wallet MERCHANT $AMOUNT format, GMS wallet channel, and incomplete captures as needsDetails', () => {
    const samsungReal = parseNotification({
      packageName: 'com.samsung.android.spay',
      title: 'SimplyCash Card from American Express',
      text: 'GOOGLE SERVICES $31.64',
      timestampMs: 1_765_160_000_000,
      fallbackCurrency: 'CAD',
    });
    expect(samsungReal.shouldCapture).toBe(true);
    if (samsungReal.shouldCapture) {
      expect(samsungReal.capture.amountMinor).toBe(3164);
      expect(samsungReal.capture.currency).toBe('CAD');
      expect(samsungReal.capture.merchant).toBe('GOOGLE SERVICES');
      expect(samsungReal.capture.needsDetails).toBe(false);
    }

    const gmsNonPay = parseNotification({
      packageName: 'com.google.android.gms',
      channelId: 'nearby_sharing_alert',
      title: 'Quick Share',
      text: 'Shared $5.00 file note',
      timestampMs: 1_765_160_100_000,
    });
    expect(gmsNonPay).toEqual({ shouldCapture: false, reason: 'non-payment' });

    const incomplete = parseNotification({
      packageName: 'com.scotiabank.banking',
      title: 'Scotiabank',
      text: 'Purchase transaction approved at Costco Wholesale',
      timestampMs: 1_765_160_200_000,
      fallbackCurrency: 'CAD',
    });
    expect(incomplete.shouldCapture).toBe(true);
    if (incomplete.shouldCapture) {
      expect(incomplete.capture.merchant).toBe('Costco Wholesale');
      expect(incomplete.capture.amountMinor).toBe(0);
      expect(incomplete.capture.needsDetails).toBe(true);
    }
  });
});

describe('capture amounts with thousands separators', () => {
  const parse = (text: string) =>
    parseNotification({ packageName: 'com.google.android.apps.walletnfcrel', title: 'Paid', text, timestampMs: 0 });
  it('reads $1,234.56 and 1.234,56 € in full instead of the first digits', () => {
    expect(parse('You paid $1,234.56 at Best Buy')).toMatchObject({ shouldCapture: true, capture: { amountMinor: 123456 } });
    expect(parse('Zahlung 1.234,56 € bei MediaMarkt')).toMatchObject({ shouldCapture: true, capture: { amountMinor: 123456 } });
    expect(parse('You paid $14.50 at Cafe')).toMatchObject({ capture: { amountMinor: 1450 } });
  });
});
