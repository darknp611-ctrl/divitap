import { describe, expect, it } from 'vitest';
import { tokens } from '../theme/tokens';

function lum(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text sits on these surfaces in both themes: cards, the hero tiles, containers, and category tones. */
describe.each(['light', 'dark'] as const)('%s surfaces keep text readable (AA 4.5:1)', (scheme) => {
  const c = tokens.colors[scheme];
  const pairs: Array<[string, string, string]> = [
    ['text on surfaceLow (card)', c.text, c.surfaceLow],
    ['text on surfaceHigh (track/chip)', c.text, c.surfaceHigh],
    ['textMuted on surfaceLow', c.textMuted, c.surfaceLow],
    ['onOwed on owed (income tile)', c.onOwed, c.owed],
    ['onOwe on owe (spent tile)', c.onOwe, c.owe],
    ['onPending on pending', c.onPending, c.pending],
    ['onOwedContainer on owedContainer', c.onOwedContainer, c.owedContainer],
    ['onOweContainer on oweContainer', c.onOweContainer, c.oweContainer],
    ['onPendingContainer on pendingContainer', c.onPendingContainer, c.pendingContainer],
    ['onPrimaryContainer on primaryContainer', c.onPrimaryContainer, c.primaryContainer],
    ['onPrimary on primaryFill (buttons, hero)', c.onPrimary, c.primaryFill],
    ['text on background', c.text, c.background],
  ];
  it.each(pairs)('%s', (_label, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('category tones', () => {
  it.each([
    ['dark', tokens.categories],
    ['light', tokens.categoriesLight],
  ] as const)('%s: label text on each container is readable', (_scheme, cats) => {
    for (const [name, tone] of Object.entries(cats)) {
      expect(ratio(tone.onContainer, tone.container), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});
