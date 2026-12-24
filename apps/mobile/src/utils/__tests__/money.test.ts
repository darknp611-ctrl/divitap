import { describe, expect, it } from 'vitest';
import { currencySymbol, formatMoney, plainMoney, plainSymbol } from '../money';
import { money } from '../../components/personal/money';
import { detectCategory } from '../../data/categories';

describe('formatMoney', () => {
  it('draws symbol, space, figure', () => {
    expect(formatMoney(6420, 'CAD')).toBe('$ 64.20');
  });
  it('signs on request and uses currency decimals', () => {
    expect(formatMoney(8600, 'CAD', 'auto')).toBe('+$ 86.00');
    expect(formatMoney(-1450, 'USD', 'auto')).toBe('-$ 14.50');
    expect(formatMoney(500, 'JPY')).toBe('¥ 500');
  });
  it('falls back to the code for unknown currencies', () => {
    expect(currencySymbol('XYZ')).toBe('XYZ');
  });
});

describe('Groups and Friends money', () => {
  it('draws every dollar as $ and other currencies with their own symbol', () => {
    expect(['CAD', 'USD', 'AUD', 'INR', 'XYZ'].map(plainSymbol)).toEqual(['$', '$', '$', '₹', 'XYZ']);
    expect(plainMoney(-123_456, 'AUD')).toBe('$1,234.56');
  });
  it('keeps a space only after a symbol made of letters', () => {
    expect(plainMoney(1_000, 'INR')).toBe('₹10.00');
    expect(plainMoney(1_000, 'CHF')).toBe('Fr 10.00');
  });
  it('draws the same in Personal, with a minus sign', () => {
    expect(money(1_000, 'CAD')).toBe('$10.00');
    expect(money(-1_000, 'CAD')).toBe('-$10.00');
  });
});

describe('detectCategory', () => {
  it('matches merchants to sub categories', () => {
    expect(detectCategory('Walmart Supercentre').sub.label).toBe('Groceries');
    expect(detectCategory('Hydro Electric Bill').sub.label).toBe('Electricity');
    expect(detectCategory('Uber Trip Downtown').category.key).toBe('transport');
  });
  it('does not match short keywords inside words', () => {
    expect(detectCategory('Starting fee').category.key).toBe('uncategorized');
  });
  it('falls back to General', () => {
    expect(detectCategory('').sub.label).toBe('General');
  });
});
