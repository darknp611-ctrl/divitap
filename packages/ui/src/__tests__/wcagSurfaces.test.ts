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

/** fg painted over bg at the given opacity. */
function over(fg: string, bg: string, alpha: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(ch(fg, i) * alpha + ch(bg, i) * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`;
}

describe.each(['light', 'dark'] as const)('%s glass, backdrop and outlines', (scheme) => {
  const c = tokens.colors[scheme];

  it('text and muted text stay readable on the solid glass fallback and on every card surface', () => {
    for (const bg of [c.glassFallback, c.surface, c.surfaceLow, c.surfaceMuted]) {
      expect(ratio(c.text, bg), `text on ${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.textMuted, bg), `textMuted on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('headings and notes stay readable on the live backdrop, even where both glows overlap', () => {
    const glow = tokens.effects.glowOpacity[scheme];
    for (const stop of [c.backdropStart, c.backdropEnd]) {
      const worst = [stop, over(c.glowA, stop, glow), over(c.glowB, stop, glow), over(c.glowB, over(c.glowA, stop, glow), glow)];
      for (const bg of worst) {
        expect(ratio(c.text, bg), `text on ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(c.textMuted, bg), `textMuted on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('control outlines are visible (3:1)', () => {
    for (const bg of [c.surface, c.surfaceMuted, c.glassFallback]) {
      expect(ratio(c.outline, bg), `outline on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('hero text is readable on every hero colour', () => {
    for (const bg of [c.heroStart, c.heroMid, c.heroEnd]) {
      expect(ratio(c.onHero, bg), `onHero on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

/** The number sits between the card's lit top left and its middle (HeroCard gradient stops 0 and 0.45). */
describe.each(['light', 'dark'] as const)('%s balance card', (scheme) => {
  const c = tokens.colors[scheme];
  const lit = scheme === 'dark' ? over(c.text, c.primaryFill, 0.28) : over(c.surface, c.primaryFill, 0.4);

  it('balanceNegative is readable where the number sits', () => {
    for (const bg of [lit, c.primaryFill]) expect(ratio(c.balanceNegative, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('balancePositive is the green the owner picked from pictures', () => {
    // Below 3:1 (large text) in dark, and about 2.5:1 towards the card's middle: the owner accepted this for the look.
    expect(c.balancePositive).toBe('#008A00');
    expect(ratio(c.balancePositive, lit)).toBeGreaterThanOrEqual(scheme === 'dark' ? 2.8 : 3);
  });
});
