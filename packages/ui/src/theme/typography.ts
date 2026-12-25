// Type scale from the HTML mockups' tailwind config (size / line height / weight / tracking in em).
// Family names match the @expo-google-fonts exports loaded in apps/mobile/App.tsx.
import type { TextStyle } from 'react-native';

export const fontFamilies = {
  display800: 'PlusJakartaSans_800ExtraBold',
  display700: 'PlusJakartaSans_700Bold',
  display600: 'PlusJakartaSans_600SemiBold',
  body500: 'Inter_500Medium',
  body600: 'Inter_600SemiBold',
  body700: 'Inter_700Bold',
  mono600: 'FiraCode_600SemiBold',
} as const;

const s = (
  size: number,
  lineHeight: number,
  fontFamily: string,
  letterSpacingEm = 0,
): TextStyle => ({ fontSize: size, lineHeight, fontFamily, letterSpacing: size * letterSpacingEm });

/**
 * For text inside a pill, tab, chip or badge of a fixed size: it still grows with the phone's text size, up to 1.3 times,
 * so the label is not cut off. Everything else grows without a limit.
 */
export const compactText = { maxFontSizeMultiplier: 1.3 } as const;

export const type = {
  displayLg: s(40, 44, fontFamilies.display800, -0.03),
  displayLgMobile: s(32, 36, fontFamilies.display800, -0.03),
  headlineLg: s(24, 30, fontFamilies.display800, -0.02),
  headlineMd: s(20, 26, fontFamilies.display700, -0.01),
  headlineSm: s(18, 24, fontFamilies.display700, -0.01),
  titleMd: s(16, 22, fontFamilies.display700),
  bodyMd: s(14, 20, fontFamilies.body500),
  bodySm: s(12, 18, fontFamilies.body500),
  labelLg: s(13, 18, fontFamilies.body700),
  labelSm: s(11, 16, fontFamilies.body600),
  monoSm: s(11, 16, fontFamilies.mono600),
} as const;
