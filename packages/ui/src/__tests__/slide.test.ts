import { describe, expect, it } from 'vitest';
import { tokens } from '../theme/tokens';
import { pickOne, slideAccepted, slideOffset, stripIndex } from '../theme/slide';

describe('slide to settle', () => {
  it('follows the finger to the right only, and never past the row', () => {
    expect(slideOffset(-40, 300)).toBe(0);
    expect(slideOffset(90, 300)).toBe(90);
    expect(slideOffset(900, 300)).toBe(300);
  });
  it('counts only a slide of at least a third of the row', () => {
    expect(slideAccepted(99, 300)).toBe(false);
    expect(slideAccepted(100, 300)).toBe(true);
    expect(slideAccepted(50, 0)).toBe(false);
  });
});

describe('choosing who paid and who received', () => {
  it('selects, deselects on a second tap, and never allows the same person on both sides', () => {
    expect(pickOne({ from: null, to: 'sam' }, 'from', 'me')).toEqual({ from: 'me', to: 'sam' });
    expect(pickOne({ from: 'me', to: 'sam' }, 'from', 'me')).toEqual({ from: null, to: 'sam' });
    expect(pickOne({ from: 'me', to: 'sam' }, 'from', 'sam')).toEqual({ from: 'sam', to: null });
    expect(pickOne({ from: 'me', to: null }, 'to', 'me')).toEqual({ from: null, to: 'me' });
  });
});

it('the text behind the row is readable in both themes', () => {
  const lum = (hex: string) =>
    [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4))
      .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const c of [tokens.colors.light, tokens.colors.dark]) {
    const [hi, lo] = [lum(c.onOwedContainer), lum(c.owedContainer)].sort((a, b) => b - a);
    expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});

describe('colour strip', () => {
  it('picks the colour nearest the middle and stays inside the row', () => {
    expect([-20, 0, 31, 33, 128, 9_999].map((x) => stripIndex(x, 64, 10))).toEqual([0, 0, 0, 1, 2, 9]);
  });
});
