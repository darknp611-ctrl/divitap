import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { currencyExponent, formatMinorUnits, groupThousands, type BudgetProgress } from '@divitap/core';
import { tokens, type, useTheme } from '@divitap/ui';

function money(minor: number, currency: string): string {
  return `${currency} ${groupThousands(formatMinorUnits(Math.abs(minor), currencyExponent(currency)))}`;
}

/** One budget as a bar: green while safe, amber from 80%, red once over. */
export function BudgetBar({
  progress,
  testID,
  badgeTestID,
  overLabel,
}: {
  progress: BudgetProgress;
  testID?: string;
  badgeTestID?: string;
  overLabel: string;
}) {
  const { colors } = useTheme();
  const pct = Math.min(100, progress.percentUsed);
  const tone = progress.isOverBudget ? colors.owe : progress.percentUsed >= 80 ? colors.pending : colors.owed;
  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.row}>
        <Text style={[type.titleMd, { color: colors.text }]}>{progress.category === 'ALL' ? 'Overall' : progress.category}</Text>
        <Text
          testID={progress.isOverBudget ? badgeTestID : undefined}
          style={[type.monoSm, { color: progress.isOverBudget ? colors.negative : colors.textMuted }]}
        >
          {progress.isOverBudget ? overLabel : `${progress.percentUsed}%`}
        </Text>
      </View>
      <View
        style={[styles.track, { backgroundColor: colors.surfaceHigh }]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: pct }}
      >
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: tone }]} />
      </View>
      <View style={styles.row}>
        <Text style={[type.bodySm, { color: colors.textMuted }]}>{`${money(progress.spentMinor, progress.currency)} spent`}</Text>
        <Text style={[type.bodySm, { color: colors.textMuted }]}>
          {progress.remainingMinor >= 0
            ? `${money(progress.remainingMinor, progress.currency)} left`
            : `${money(progress.remainingMinor, progress.currency)} over`}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, paddingVertical: tokens.spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
});
