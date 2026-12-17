import { describe, expect, it } from 'vitest';
import { currencySymbol, formatMoney } from '../money';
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
