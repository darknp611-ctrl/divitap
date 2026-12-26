import React from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { compactText, type } from '../theme/typography';
import { usePressScale } from './usePressScale';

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
  const { onPressIn, onPressOut, scaleStyle } = usePressScale(0.95);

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
  const bg = solid ? colors.primaryFill : selected ? active.bg : colors.surfaceLow;
  const border = solid ? colors.primaryFill : selected ? active.border : colors.outline;
  const fg = solid ? colors.onPrimary : selected ? active.fg : colors.text;

  return (
    <Animated.View style={scaleStyle}>
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text
        {...compactText}
        style={[
          styles.label,
          type.labelLg,
          { color: fg },
        ]}
      >
        {label}
      </Text>
    </Pressable>
    </Animated.View>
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
  label: {
    fontSize: 13,
  },
});
