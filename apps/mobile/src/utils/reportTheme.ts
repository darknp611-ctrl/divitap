import type { ReportTheme } from '@divitap/core';
import { tokens } from '@divitap/ui/src/theme/tokens';
import { categoryTone } from './personalView';

const c = tokens.colors.light;

/** Reports are printed on white, so they always wear the light colours. */
export const reportTheme: ReportTheme = {
  ink: c.text,
  muted: c.textMuted,
  line: c.border,
  soft: c.surfaceMuted,
  card: c.surface,
  brand: c.primary,
  onBrand: c.surface,
  good: c.positive,
  bad: c.negative,
  // Not mint: that is a category's colour.
  paid: c.positiveFill,
  share: c.chartSecondary,
  colorOf: (category) =>
    category === 'Other' ? c.outlineMuted : categoryTone(category, tokens.categoriesLight, { mint: c.mint, indigo: c.chartSecondary, coral: c.owe }),
};
