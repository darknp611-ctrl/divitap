import { describe, expect, it } from 'vitest';
import { canRouteTo, routeCapture, type RoutableCapture } from '../index';

const base: RoutableCapture = { id: 'c1', amountMinor: 1234, currency: 'cad', merchant: 'Starbucks', createdAtMs: Date.UTC(2026, 11, 22, 12), profileId: null };

describe('routing a captured payment', () => {
  it('is an expense unless it was captured as an earning', () => {
    expect(routeCapture(base, 's').kind).toBe('expense');
    expect(routeCapture({ ...base, kind: 'income', category: 'Salary' }, 's')).toMatchObject({ kind: 'income', category: 'Salary', currency: 'CAD' });
  });

  it('does not guess a spending category for an earning', () => {
    expect(routeCapture({ ...base, kind: 'income' }, 's').category).toBe('Other income');
  });

  it('an earning never goes to a debt profile, where it would count as a debt payment', () => {
    expect(canRouteTo({ currency: 'CAD', kind: 'debt' }, { currency: 'CAD', kind: 'income' })).toBe(false);
    expect(canRouteTo({ currency: 'CAD', kind: 'debt' }, { currency: 'CAD', kind: 'expense' })).toBe(true);
    expect(canRouteTo({ currency: 'CAD' }, { currency: 'cad', kind: 'income' })).toBe(true);
    expect(canRouteTo({ currency: 'USD' }, { currency: 'CAD', kind: 'expense' })).toBe(false);
  });
});
