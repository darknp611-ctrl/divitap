import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface SnackbarProps {
  visible: boolean;
  message: string;
  tone?: 'neutral' | 'success' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

export function Snackbar({
  visible,
  message,
  tone = 'neutral',
  actionLabel,
  onAction,
  testID,
}: SnackbarProps) {
  const { colors } = useTheme();

  if (!visible) return null;

  const palette = (() => {
    switch (tone) {
      case 'success':
        return { bg: colors.positiveFill, fg: colors.onPrimary, actionFg: colors.onPrimary };
      case 'warning':
        return { bg: colors.warningFill, fg: colors.onPrimary, actionFg: colors.onPrimary };
      case 'error':
        return { bg: colors.negativeFill, fg: colors.onPrimary, actionFg: colors.onPrimary };
      case 'neutral':
      default:
        return { bg: colors.text, fg: colors.background, actionFg: colors.background };
    }
  })();

  return (
    <View
      testID={testID}
      accessibilityLiveRegion="polite"
      style={[
        styles.bar,
        {
          backgroundColor: palette.bg,
          shadowColor: colors.text,
        },
      ]}
    >
      <Text style={[styles.message, { color: palette.fg }]}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          testID={testID ? `${testID}-action` : undefined}
          style={styles.actionBtn}
        >
          <Text style={[styles.actionLabel, { color: palette.actionFg }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 48,
    borderRadius: tokens.radius.md,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
    shadowOpacity: tokens.elevation.md.shadowOpacity,
    shadowRadius: tokens.elevation.md.shadowRadius,
    shadowOffset: { width: 0, height: tokens.elevation.md.shadowOffsetY },
    elevation: tokens.elevation.md.elevation,
  },
  message: {
    flex: 1,
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  actionBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.sm,
  },
  actionLabel: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
});
