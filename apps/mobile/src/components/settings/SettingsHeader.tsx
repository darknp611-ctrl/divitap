import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { compactText, tokens, useTheme } from '@divitap/ui';
import { useT } from '../../i18n';

export interface SettingsHeaderProps {
  title: string;
  signInLabel: string;
  allOpen: boolean;
  onSignIn: () => void;
  onToggleAll: () => void;
}

function Pill({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: colors.primarySoft, borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Text {...compactText} style={[styles.pillText, { color: colors.primary }]}>{label}</Text>
    </Pressable>
  );
}

/** Screen title with the Sign in shortcut and the Expand All / Collapse All switch. */
export function SettingsHeader({ title, signInLabel, allOpen, onSignIn, onToggleAll }: SettingsHeaderProps) {
  const tr = useT();
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.actions}>
        <Pill label={signInLabel} onPress={onSignIn} testID="settings-signin-btn" />
        <Pill
          label={allOpen ? tr('uiCollapseAll') : tr('uiExpandAll')}
          onPress={onToggleAll}
          testID={allOpen ? 'settings-collapse-all-btn' : 'settings-expand-all-btn'}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: tokens.spacing.xs },
  title: { fontSize: tokens.typography.sizes.display, fontWeight: tokens.typography.weights.bold, letterSpacing: -0.5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm - 1 },
  pill: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md - 4,
    paddingVertical: tokens.spacing.xs + 2,
  },
  pillText: { fontSize: tokens.typography.sizes.caption, fontWeight: tokens.typography.weights.bold },
});
