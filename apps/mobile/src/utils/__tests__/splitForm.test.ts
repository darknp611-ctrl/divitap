import { describe, expect, it } from 'vitest';
import type { SplitType } from '@divitap/core';
import { computeSplit, type SplitTexts } from '../splitForm';

const none: SplitTexts = { exact: {}, percent: {}, shares: {}, adjustment: {}, manual_itemized: {} };
const split = (splitType: SplitType, amountText: string, texts: Partial<SplitTexts> = {}) =>
  computeSplit({ amountText, currency: 'CAD', locale: 'en', splitType, participantIds: ['a', 'b'], texts: { ...none, ...texts }, nameOf: (id) => id.toUpperCase() });
const minors = (r: ReturnType<typeof split>) => Object.fromEntries(r.shares.map((s) => [s.participantId, s.shareMinor]));

describe('the split on the Add expense screen', () => {
  it('turns what is typed into shares in every mode', () => {
    expect(minors(split('equal', '10.00'))).toEqual({ a: 500, b: 500 });
    expect(minors(split('exact', '10', { exact: { a: '7.5', b: '2.5' } }))).toEqual({ a: 750, b: 250 });
    expect(minors(split('percent', '10', { percent: { a: '25', b: '75' } }))).toEqual({ a: 250, b: 750 });
    expect(minors(split('shares', '9', { shares: { b: '2' } }))).toEqual({ a: 300, b: 600 });
    expect(minors(split('adjustment', '10', { adjustment: { a: '-2' } }))).toEqual({ a: 400, b: 600 });
    const items = split('manual_itemized', '10', { manual_itemized: { a: '4' } });
    expect(minors(items)).toEqual({ a: 700, b: 300 });
    expect(items.restMinor).toBe(600);
  });

  it('says what is wrong instead of guessing', () => {
    expect(split('equal', '').error).toBe('Enter a valid positive total amount.');
    expect(split('exact', '10', { exact: { a: '7', b: '2' } }).error).toBe('The amounts must add up to the total.');
    expect(split('manual_itemized', '10', { manual_itemized: { a: 'x' } }).error).toBe('Check the amount for A.');
    expect(split('manual_itemized', '10', { manual_itemized: { a: '12' } }).error).toContain('2.00 more than the total');
  });
});
