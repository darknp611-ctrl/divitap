import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { type } from '../theme/typography';
import { Sheen } from './Sheen';

export interface ChipProps {
  label: string;
  selected?: boolean;
  tone?: 'primary' | 'secondary' | 'positive' | 'negative' | 'warning' | 'accent';
  onPress?: () => void;
  testID?: string;
}

export function Chip({
  label,
  selected = false,
  tone = 'secondary',
  onPress,
  testID,
}: ChipProps) {
  const { colors } = useTheme();

  const resolveTone = () => {
    switch (tone) {
      case 'primary':
        return { bg: colors.primarySoft, border: colors.primary, fg: colors.primary };
      case 'positive':
        return { bg: colors.positiveSoft, border: colors.positive, fg: colors.positive };
      case 'negative':
        return { bg: colors.negativeSoft, border: colors.negative, fg: colors.negative };
      case 'warning':
        return { bg: colors.warningSoft, border: colors.warning, fg: colors.warning };
      case 'accent':
        return { bg: colors.accentSoft, border: colors.accent, fg: colors.accent };
      case 'secondary':
      default:
        return { bg: colors.secondarySoft, border: colors.secondary, fg: colors.secondary };
    }
  };

  const active = resolveTone();
  // Selection chips are solid aqua; status tones (positive/negative/warning) stay soft badges.
  const solid = selected && (tone === 'primary' || tone === 'secondary' || tone === 'accent');
  const bg = solid ? colors.primary : selected ? active.bg : colors.surfaceLow;
  const border = solid ? colors.primary : selected ? active.border : colors.border;
  const fg = solid ? colors.onPrimary : selected ? active.fg : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: pressed ? 0.85 : 1,
        },
        solid && { ...styles.glow, shadowColor: colors.primary },
      ]}
    >
      <Sheen radius={tokens.radius.pill} highlight={solid ? 0.26 : 0.1} shade={solid ? 0.2 : 0.12} />
      <Text
        style={[
          styles.label,
          type.labelLg,
          { color: fg },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 40,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glow: {
    elevation: 6,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  label: {
    fontSize: 13,
  },
});
