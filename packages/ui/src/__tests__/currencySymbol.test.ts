import { describe, expect, it } from 'vitest';
import { currencySymbol } from '../format';

describe('currencySymbol', () => {
  it('gives the narrow symbol for common currencies', () => {
    expect(currencySymbol('USD')).toBe('$');
    expect(currencySymbol('EUR')).toBe('€');
    expect(currencySymbol('INR')).toBe('₹');
  });

  it('falls back to the code for an invalid currency', () => {
    expect(currencySymbol('NOPE1')).toBe('NOPE1');
  });
});
