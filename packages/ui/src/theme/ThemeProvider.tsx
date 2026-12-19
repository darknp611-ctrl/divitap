import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';
import { tokens, type ColorScheme, type ThemeColors, type ThemeMode } from './tokens';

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
    return () => {
      mounted = false;
      sub.remove();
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
    }),
    [mode, scheme, reduceMotion]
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
    };
  }
  return ctx;
}
