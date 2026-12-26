import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  addMoney,
  createMoney,
  detectDeviceDefaultCurrency,
  groupThousands,
  subtractMoney,
} from '../money';

describe('money', () => {
  it('enforces integer minor units and 3-letter ISO currency codes', () => {
    expect(() => createMoney(12.5, 'USD')).toThrow(RangeError);
    expect(() => createMoney(100, 'us')).toThrow(RangeError);
    expect(createMoney(1050, 'usd')).toEqual({ amountMinor: 1050, currency: 'USD' });
  });

  it('rejects adding or subtracting mismatched currencies', () => {
    const usd = createMoney(500, 'USD');
    const cad = createMoney(500, 'CAD');
    expect(() => addMoney(usd, cad)).toThrow();
    expect(() => subtractMoney(usd, cad)).toThrow();
  });

  it('satisfies add/subtract inverse property over integer minor units', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
        fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
        (aVal, bVal) => {
          const a = createMoney(aVal, 'USD');
          const b = createMoney(bVal, 'USD');
          expect(subtractMoney(addMoney(a, b), b)).toEqual(a);
        }
      )
    );
  });

  it('detects default home currency from device locale', () => {
    expect(detectDeviceDefaultCurrency('en-CA')).toBe('CAD');
    expect(detectDeviceDefaultCurrency('fr-FR')).toBe('EUR');
    expect(detectDeviceDefaultCurrency('en-GB')).toBe('GBP');
    expect(detectDeviceDefaultCurrency('en-US')).toBe('USD');
  });
});

describe('groupThousands', () => {
  it('groups the whole part and leaves decimals and small figures alone', () => {
    expect(groupThousands('0.00')).toBe('0.00');
    expect(groupThousands('999.99')).toBe('999.99');
    expect(groupThousands('1000.00')).toBe('1,000.00');
    expect(groupThousands('1234567.50')).toBe('1,234,567.50');
    expect(groupThousands('1200')).toBe('1,200');
    expect(groupThousands('100000')).toBe('100,000');
  });
});
