import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';
import { useLowPowerMode } from 'expo-battery';
import { tokens, type ColorScheme, type ThemeColors, type ThemeMode } from './tokens';
import { glassMode, type GlassMode } from './visualMode';

export interface CategoryTone {
  readonly fill: string;
  readonly container: string;
  readonly onContainer: string;
}

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  scheme: ColorScheme;
  colors: ThemeColors;
  categories: Record<keyof typeof tokens.categories, CategoryTone>;
  reduceMotion: boolean;
  /** Battery saver is on: no ambient motion, no blur. */
  lowPower: boolean;
  glass: GlassMode;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  children,
  initialMode = 'dark',
  onModeChange,
}: {
  children: React.ReactNode;
  initialMode?: ThemeMode;
  /** Called when the person picks a theme, so the app can remember it. */
  onModeChange?: (mode: ThemeMode) => void;
}) {
  const [mode, setModeState] = useState<ThemeMode>(initialMode);
  const setMode = React.useCallback(
    (next: ThemeMode) => {
      setModeState(next);
      onModeChange?.(next);
    },
    [onModeChange]
  );
  const [reduceMotion, setReduceMotion] = useState(false);
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const lowPower = useLowPowerMode();

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (mounted) setReduceTransparency(Boolean(enabled));
      })
      .catch(() => {});
    const transparencySub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', (enabled) => {
      setReduceTransparency(Boolean(enabled));
    });
    return () => {
      mounted = false;
      sub.remove();
      transparencySub.remove();
    };
  }, []);

  // Dark is the default (the mockups are dark); Settings > Theme can switch to light or follow the system.
  const systemScheme = useColorScheme();
  const scheme: ColorScheme = mode === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : mode;

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      setMode,
      scheme,
      colors: tokens.colors[scheme],
      categories: scheme === 'light' ? tokens.categoriesLight : tokens.categories,
      reduceMotion,
      lowPower,
      glass: glassMode({ platform: Platform.OS, apiLevel: Platform.OS === 'android' ? Platform.Version : 0, lowPower, reduceTransparency }),
    }),
    [lowPower, mode, setMode, reduceMotion, reduceTransparency, scheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      mode: 'light',
      setMode: () => {},
      scheme: 'light',
      colors: tokens.colors.light,
      categories: tokens.categoriesLight,
      reduceMotion: false,
      lowPower: false,
      glass: 'solid',
    };
  }
  return ctx;
}
