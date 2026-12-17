import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface ToggleProps {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  testID?: string;
}

export function Toggle({ label, description, value, onValueChange, testID }: ToggleProps) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={() => onValueChange(!value)}
      testID={testID}
      style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
    >
      <View style={styles.copy}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        {description ? (
          <Text style={[styles.desc, { color: colors.textMuted }]}>{description}</Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.disabledBg, true: colors.primaryFill }}
        thumbColor={colors.onTile}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
  },
  copy: {
    flex: 1,
    marginRight: tokens.spacing.md,
  },
  label: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
  desc: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.xs,
  },
});
