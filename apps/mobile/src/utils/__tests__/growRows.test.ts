import { expect, it } from 'vitest';
import { shouldGrow } from '../growRows';

it('draws more rows near the end, once per page height', () => {
  const at = (offsetY: number, pageHeight = 5000) => ({ offsetY, viewHeight: 800, pageHeight });
  expect(shouldGrow(at(0), null)).toBe(false);
  expect(shouldGrow(at(2700), null)).toBe(true);
  expect(shouldGrow(at(4200), 5000)).toBe(false);
  expect(shouldGrow(at(6000, 7400), 5000)).toBe(true);
});
