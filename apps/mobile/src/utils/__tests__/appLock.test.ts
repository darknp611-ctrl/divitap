import { expect, it } from 'vitest';
import { locksAgain } from '../appLock';

it('asks again after a minute away, or when the clock went back, but not for a quick look elsewhere', () => {
  expect(locksAgain(null, 1_000_000)).toBe(false);
  expect(locksAgain(1_000_000, 1_059_999)).toBe(false);
  expect(locksAgain(1_000_000, 1_060_000)).toBe(true);
  expect(locksAgain(1_000_000, 999_999)).toBe(true);
});
