// AUTO-GENERATED from design/tokens.json via `npm run design:build`.
// Do not edit manually; edit design/tokens.json and re-run `npm run design:build`.

export const tokens = {
  "colors": {
    "light": {
      "background": "#F6F6F3",
      "surface": "#FFFFFF",
      "surfaceMuted": "#EDEDE8",
      "text": "#15171A",
      "textMuted": "#595E66",
      "border": "#E2E2DB",
      "primary": "#243FB0",
      "primaryFill": "#2A47C7",
      "onPrimary": "#FFFFFF",
      "primarySoft": "#E9EDFB",
      "secondary": "#343C48",
      "secondaryFill": "#3A4452",
      "secondarySoft": "#ECEEF1",
      "positive": "#17703F",
      "positiveFill": "#1E7A4C",
      "positiveSoft": "#E5F2EA",
      "negative": "#B3261E",
      "negativeFill": "#C23B2E",
      "negativeSoft": "#FBEBE9",
      "warning": "#8A5A00",
      "warningFill": "#946000",
      "warningSoft": "#FBF2DE",
      "accent": "#243FB0",
      "accentFill": "#2A47C7",
      "accentSoft": "#E9EDFB",
      "disabledBg": "#E6E7E9",
      "disabledText": "#5A6370"
    },
    "dark": {
      "background": "#0E0F12",
      "surface": "#16181C",
      "surfaceMuted": "#1E2126",
      "text": "#EDEEF0",
      "textMuted": "#9AA0AA",
      "border": "#2A2E35",
      "primary": "#9DB1FF",
      "primaryFill": "#9DB1FF",
      "onPrimary": "#0A1033",
      "primarySoft": "#1A2447",
      "secondary": "#C6CBD3",
      "secondaryFill": "#C6CBD3",
      "secondarySoft": "#23272D",
      "positive": "#6FD39A",
      "positiveFill": "#6FD39A",
      "positiveSoft": "#12281C",
      "negative": "#F28B90",
      "negativeFill": "#F28B90",
      "negativeSoft": "#2E1517",
      "warning": "#E8B14A",
      "warningFill": "#E8B14A",
      "warningSoft": "#2B2110",
      "accent": "#9DB1FF",
      "accentFill": "#9DB1FF",
      "accentSoft": "#1A2447",
      "disabledBg": "#20242A",
      "disabledText": "#8C93A0"
    }
  },
  "typography": {
    "fontFamily": "System",
    "sizes": {
      "display": 32,
      "title": 22,
      "subtitle": 18,
      "body": 16,
      "caption": 13
    },
    "weights": {
      "regular": "400",
      "medium": "500",
      "semibold": "600",
      "bold": "600"
    }
  },
  "spacing": {
    "xs": 4,
    "sm": 8,
    "md": 16,
    "lg": 24,
    "xl": 32,
    "xxl": 48
  },
  "radius": {
    "sm": 8,
    "md": 12,
    "lg": 16,
    "pill": 999
  },
  "elevation": {
    "none": {
      "shadowOpacity": 0,
      "shadowRadius": 0,
      "shadowOffsetY": 0,
      "elevation": 0
    },
    "sm": {
      "shadowOpacity": 0.05,
      "shadowRadius": 6,
      "shadowOffsetY": 2,
      "elevation": 1
    },
    "md": {
      "shadowOpacity": 0.08,
      "shadowRadius": 12,
      "shadowOffsetY": 4,
      "elevation": 3
    }
  }
} as const;

export type ThemeMode = 'light' | 'dark' | 'system';
export type ColorScheme = 'light' | 'dark';
export type ThemeColors = (typeof tokens.colors)['light'] | (typeof tokens.colors)['dark'];
export type DesignTokens = typeof tokens;
