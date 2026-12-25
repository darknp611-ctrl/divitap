import React from 'react';
import { useUiText } from '../theme/uiText';
import { Pressable, StyleSheet, Text } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface FloatingActionButtonProps {
  label?: string;
  icon: React.ReactNode;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

export function FloatingActionButton({
  label,
  icon,
  onPress,
  accessibilityLabel,
  testID,
}: FloatingActionButtonProps) {
  const { colors } = useTheme();
  const words = useUiText();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label ?? words.add}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.fab,
        {
          backgroundColor: colors.primaryFill,
          borderColor: colors.primaryFill,
          shadowColor: colors.primaryFill,
          opacity: pressed ? 0.88 : 1,
        },
      ]}
    >
      {icon}
      {label ? (
        <Text style={[styles.label, { color: colors.onPrimary }]}>{label}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    minHeight: 56,
    minWidth: 56,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    paddingHorizontal: tokens.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: tokens.elevation.md.shadowOffsetY },
    elevation: 8,
  },
  label: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
});
