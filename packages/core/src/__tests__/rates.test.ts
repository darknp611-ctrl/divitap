import { describe, expect, it } from 'vitest';
import { rateToMicros } from '../rates';

describe('rateToMicros', () => {
  it('rounds to whole micros', () => {
    expect(rateToMicros(0.731234)).toBe(731234);
    expect(rateToMicros(1.0000004)).toBe(1_000_000);
    expect(rateToMicros(149.5)).toBe(149_500_000);
  });
  it('rejects unusable rates', () => {
    for (const bad of [0, -1, NaN, Infinity, 1e-9, 1e20]) expect(rateToMicros(bad)).toBeNull();
  });
});
