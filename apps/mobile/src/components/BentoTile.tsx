import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { compactText, tokens, useTheme } from '@divitap/ui';

/** One box of a bento grid: a small label over a bold value. With `onPress` it opens a choice. */
export function BentoTile({ label, value, chip, dot, muted, onPress, testID }: {
  label: string;
  value: string;
  chip?: string | null;
  dot?: boolean;
  /** Nothing is chosen yet. */
  muted?: boolean;
  onPress?: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[label, value, chip].filter(Boolean).join(', ')}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.tile, bentoBox(colors)]}
      testID={testID}
    >
      <View style={styles.row}>
        <Text style={[styles.label, { color: colors.textMuted }]} numberOfLines={1}>{label}</Text>
        {chip ? (
          <View style={[styles.chip, { backgroundColor: colors.positiveSoft }]}>
            <Text {...compactText} style={[styles.chipText, { color: colors.positive }]} numberOfLines={1}>{chip}</Text>
          </View>
        ) : onPress ? (
          <ChevronDown color={colors.textMuted} size={16} />
        ) : null}
      </View>
      <View style={styles.valueRow}>
        {dot ? <View style={[styles.dot, { backgroundColor: colors.positiveFill }]} /> : null}
        <Text style={[styles.value, { color: muted ? colors.textMuted : colors.text }]} numberOfLines={1}>{value}</Text>
      </View>
    </Pressable>
  );
}

export const bentoBox = (colors: { surfaceLow: string; border: string }) => ({
  backgroundColor: colors.surfaceLow,
  borderColor: colors.border,
  borderWidth: 1,
  borderRadius: tokens.radius.lg,
});

export const bento = StyleSheet.create({
  grid: { gap: tokens.spacing.sm },
  row: { flexDirection: 'row', gap: tokens.spacing.sm },
});

const styles = StyleSheet.create({
  tile: { flex: 1, minHeight: 68, justifyContent: 'center', gap: tokens.spacing.xs, paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.sm + tokens.spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacing.xs },
  label: { flexShrink: 1, fontSize: tokens.typography.sizes.caption, fontWeight: tokens.typography.weights.semibold },
  chip: { flexShrink: 1, borderRadius: tokens.radius.pill, paddingHorizontal: tokens.spacing.sm, paddingVertical: 2 },
  chipText: { fontSize: tokens.typography.sizes.caption - 1, fontWeight: tokens.typography.weights.bold },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs + 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  value: { flexShrink: 1, fontSize: tokens.typography.sizes.body, fontWeight: tokens.typography.weights.bold },
});
