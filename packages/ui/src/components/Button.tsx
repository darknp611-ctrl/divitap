import React from 'react';
import { Animated, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { type } from '../theme/typography';
import { Sheen } from './Sheen';
import { usePressScale } from './usePressScale';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'text' | 'ghost' | 'destructive';
  disabled?: boolean;
  disabledReason?: string;
  testID?: string;
  accessibilityLabel?: string;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  disabledReason,
  testID,
  accessibilityLabel,
  icon,
  style,
}: ButtonProps) {
  const { colors } = useTheme();
  const { onPressIn, onPressOut, scaleStyle } = usePressScale();

  const resolveColors = () => {
    if (disabled && variant !== 'text' && variant !== 'ghost') {
      return {
        bg: colors.disabledBg,
        fg: colors.disabledText,
        border: colors.border,
      };
    }
    switch (variant) {
      case 'primary':
        return {
          bg: colors.primaryFill,
          fg: colors.onPrimary,
          border: colors.primary,
        };
      case 'secondary':
        return {
          bg: colors.primaryContainer,
          fg: colors.onPrimaryContainer,
          border: colors.primary,
        };
      case 'destructive':
        return {
          bg: colors.owe,
          fg: colors.onOwe,
          border: colors.owe,
        };
      case 'text':
        return {
          bg: 'transparent',
          fg: disabled ? colors.disabledText : colors.primary,
          border: 'transparent',
        };
      case 'ghost':
      default:
        return {
          bg: 'transparent',
          fg: disabled ? colors.disabledText : colors.text,
          border: colors.outline,
        };
    }
  };

  const palette = resolveColors();
  const raised = !disabled && (variant === 'primary' || variant === 'destructive' || variant === 'secondary');

  return (
    // `style` sizes the whole button (e.g. flex: 1 in a row); on the inner Pressable alone it had no effect.
    <Animated.View style={[style, scaleStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          disabled && disabledReason
            ? `${accessibilityLabel ?? label}. ${disabledReason}`
            : accessibilityLabel ?? label
        }
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        testID={testID}
        style={({ pressed }) => [
          styles.base,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
            opacity: pressed ? 0.9 : 1,
          },
          raised && styles.raised,
          raised && { shadowColor: palette.border },
        ]}
      >
        {raised ? <Sheen radius={tokens.radius.pill} highlight={0.2} shade={0.06} /> : null}
        {icon}
        <Text
          style={[
            styles.text,
            type.labelLg,
            { color: palette.fg, marginLeft: icon ? tokens.spacing.sm : 0 },
          ]}
        >
          {label}
        </Text>
      </Pressable>
      {disabled && disabledReason ? (
        <Text
          testID={testID ? `${testID}-disabled-reason` : undefined}
          style={[styles.disabledReason, { color: colors.textMuted }]}
        >
          {disabledReason}
        </Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  raised: {
    elevation: 4,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  text: {
    fontSize: 14,
  },
  disabledReason: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.xs,
  },
});
