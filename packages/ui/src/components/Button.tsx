import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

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
          border: colors.primaryFill,
        };
      case 'secondary':
        return {
          bg: colors.secondarySoft,
          fg: colors.secondary,
          border: colors.primaryFill,
        };
      case 'destructive':
        return {
          bg: colors.negativeFill,
          fg: colors.onPrimary,
          border: colors.negativeFill,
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
          bg: colors.surface,
          fg: disabled ? colors.disabledText : colors.text,
          border: colors.border,
        };
    }
  };

  const palette = resolveColors();

  return (
    // `style` sizes the whole button (e.g. flex: 1 in a row); on the inner Pressable alone it had no effect.
    <View style={style}>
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
        testID={testID}
        style={({ pressed }) => [
          styles.base,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
            opacity: disabled ? 0.72 : pressed ? 0.85 : 1,
          },
        ]}
      >
        {icon}
        <Text
          style={[
            styles.text,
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
    </View>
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
  text: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  disabledReason: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.xs,
  },
});
