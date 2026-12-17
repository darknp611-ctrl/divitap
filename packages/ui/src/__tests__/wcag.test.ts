import { describe, expect, it } from 'vitest';
import { tokens } from '../theme/tokens';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('design tokens WCAG AA contrast', () => {
  it('meets >= 4.5:1 on light and dark semantic pairs', () => {
    const { light, dark } = tokens.colors;

    const pairs: Array<[string, string, string]> = [
      ['light.text on background', light.text, light.background],
      ['light.text on surface', light.text, light.surface],
      ['light.textMuted on background', light.textMuted, light.background],
      ['light.textMuted on surface', light.textMuted, light.surface],
      ['light.primary on surface', light.primary, light.surface],
      ['light.primary on primarySoft', light.primary, light.primarySoft],
      ['light.onPrimary on primaryFill', light.onPrimary, light.primaryFill],
      ['light.onPrimary on positiveFill', light.onPrimary, light.positiveFill],
      ['light.onPrimary on negativeFill', light.onPrimary, light.negativeFill],
      ['light.onPrimary on warningFill', light.onPrimary, light.warningFill],
      ['light.onPrimary on secondaryFill', light.onPrimary, light.secondaryFill],
      ['light.onPrimary on accentFill', light.onPrimary, light.accentFill],
      ['light.secondary on surface', light.secondary, light.surface],
      ['light.secondary on secondarySoft', light.secondary, light.secondarySoft],
      ['light.positive on surface', light.positive, light.surface],
      ['light.positive on positiveSoft', light.positive, light.positiveSoft],
      ['light.negative on surface', light.negative, light.surface],
      ['light.negative on negativeSoft', light.negative, light.negativeSoft],
      ['light.warning on surface', light.warning, light.surface],
      ['light.warning on warningSoft', light.warning, light.warningSoft],
      ['light.accent on surface', light.accent, light.surface],
      ['light.disabledText on disabledBg', light.disabledText, light.disabledBg],
      ['dark.text on background', dark.text, dark.background],
      ['dark.text on surface', dark.text, dark.surface],
      ['dark.textMuted on background', dark.textMuted, dark.background],
      ['dark.textMuted on surface', dark.textMuted, dark.surface],
      ['dark.primary on surface', dark.primary, dark.surface],
      ['dark.primary on primarySoft', dark.primary, dark.primarySoft],
      ['dark.onPrimary on primaryFill', dark.onPrimary, dark.primaryFill],
      ['dark.secondary on surface', dark.secondary, dark.surface],
      ['dark.secondary on secondarySoft', dark.secondary, dark.secondarySoft],
      ['dark.positive on surface', dark.positive, dark.surface],
      ['dark.negative on surface', dark.negative, dark.surface],
      ['dark.negative on negativeSoft', dark.negative, dark.negativeSoft],
      ['dark.warning on surface', dark.warning, dark.surface],
      ['dark.warning on warningSoft', dark.warning, dark.warningSoft],
      ['dark.accent on surface', dark.accent, dark.surface],
      ['dark.disabledText on disabledBg', dark.disabledText, dark.disabledBg],
    ];

    for (const [label, fg, bg] of pairs) {
      expect(contrastRatio(fg, bg), `${label} (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
