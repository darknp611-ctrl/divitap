import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { currencyExponent, formatMinorUnits, groupThousands, type MonthCashflow } from '@divitap/core';
import { tokens, type, useTheme } from '@divitap/ui';
import { HeroCard } from '../HeroCard';
import { Icon } from '../Icon';
import { withAlpha } from '../../utils/color';
import { useCountUp } from '../useCountUp';
import { currentMonthKey } from '../../utils/formatting';
import { shortMonth } from '../../utils/personalView';
import { MonthBars } from './MonthBars';

function figure(minor: number, currency: string): string {
  return groupThousands(formatMinorUnits(Math.abs(minor), currencyExponent(currency)));
}

/** The currency code drawn small beside the figure, so large numbers keep their weight. */
function Money({ minor, currency, style, testID, sign = '' }: { minor: number; currency: string; style: object; testID?: string; sign?: string }) {
  const flat = StyleSheet.flatten(style) as { fontSize?: number };
  return (
    <Text style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} testID={testID} accessibilityLabel={`${sign}${currency} ${figure(minor, currency)}`}>
      {sign}
      <Text style={{ fontSize: Math.round((flat.fontSize ?? 16) * 0.5) }}>{`${currency} `}</Text>
      {figure(minor, currency)}
    </Text>
  );
}

/** The first thing on Personal: what came in, what went out and what is left this month, with a 3-month comparison. */
export function CashflowCard({
  month,
  trend,
  currency,
}: {
  month: MonthCashflow;
  trend: readonly MonthCashflow[];
  currency: string;
}) {
  const { colors } = useTheme();
  const net = useCountUp(Math.abs(month.netMinor));
  const positive = month.netMinor >= 0;
  const hasIncome = month.incomeMinor > 0;
  const rate = month.savingsRatePercent;
  const prev = trend.length >= 2 ? trend[trend.length - 2] : null;
  const change =
    // Only for finished months: a half-spent month against a full one would read as a false saving.
    prev && prev.expenseMinor > 0 && month.monthKey < currentMonthKey()
      ? Math.round(((month.expenseMinor - prev.expenseMinor) * 100) / prev.expenseMinor)
      : null;
  const status = !hasIncome
    ? 'No income logged'
    : positive
      ? `Kept ${rate}% of income`
      : `Spending ${Math.abs(rate)}% over income`;

  return (
    <HeroCard style={styles.card} testID="personal-cashflow-card">
      <View style={styles.top}>
        <Text style={[type.titleMd, styles.title, { color: colors.onPrimary }]} numberOfLines={1}>Left this month</Text>
        <View style={[styles.chip, { backgroundColor: withAlpha(colors.onPrimary, 0.12) }]}>
          <Icon name={positive ? 'trending-up' : 'trending-down'} size={16} color={colors.onPrimary} />
          <Text style={[type.labelLg, { color: colors.onPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} testID="personal-savings-rate">
            {status}
          </Text>
        </View>
      </View>
      <Money minor={net} currency={currency} sign={positive ? '' : '-'} style={[type.displayLgMobile, { color: colors.onPrimary }]} testID="personal-net-amount" />

      <View style={styles.tiles}>
        <View style={[styles.tile, { backgroundColor: colors.owed }]}>
          <View style={styles.tileLabel}>
            <Icon name="arrow-downward" size={14} color={colors.onOwed} />
            <Text style={[type.labelLg, { color: colors.onOwed }]}>Income</Text>
          </View>
          <Money minor={month.incomeMinor} currency={currency} style={[type.headlineLg, { color: colors.onOwed }]} testID="personal-income-amount" />
        </View>
        <View style={[styles.tile, { backgroundColor: colors.owe }]}>
          <View style={styles.tileLabel}>
            <Icon name="arrow-upward" size={14} color={colors.onOwe} />
            <Text style={[type.labelLg, { color: colors.onOwe }]}>Spent</Text>
          </View>
          <Money minor={month.expenseMinor} currency={currency} style={[type.headlineLg, { color: colors.onOwe }]} testID="personal-spent-amount" />
        </View>
      </View>

      <View style={[styles.trend, { backgroundColor: withAlpha(colors.onPrimary, 0.1) }]}>
        <View style={styles.trendHead}>
          <Text style={[type.labelLg, { color: colors.onPrimary }]} testID="personal-spend-change">
            {change === null ? 'Last 3 months' : `Spending ${change <= 0 ? 'down' : 'up'} ${Math.abs(change)}% vs ${shortMonth(prev!.monthKey)}`}
          </Text>
          <View style={styles.key}>
            <View style={[styles.dot, { backgroundColor: colors.owed }]} />
            <Text style={[type.monoSm, { color: colors.onPrimary }]}>in</Text>
            <View style={[styles.dot, { backgroundColor: colors.owe }]} />
            <Text style={[type.monoSm, { color: colors.onPrimary }]}>out</Text>
          </View>
        </View>
        <MonthBars
          points={trend}
          selectedMonthKey={month.monthKey}
          textColor={colors.onPrimary}
          incomeColor={colors.owed}
          spentColor={colors.owe}
          testID="personal-trend-bars"
        />
      </View>
    </HeroCard>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4 },
  title: { flexShrink: 0 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, flexShrink: 1 },
  tiles: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, borderRadius: 20, padding: 14, gap: 8 },
  tileLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trend: { borderRadius: 20, padding: 14, gap: tokens.spacing.sm },
  trendHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
