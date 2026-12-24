import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DebtBalance, MonthFlow, SpendingReport } from '@divitap/core';
import { BottomSheet, tokens, type, useTheme } from '@divitap/ui';
import { money } from './money';

/** Expanded report: spending breakdown for regular views, opening-to-closing for a debt profile. */
export function SpendingReportSheet({
  visible,
  onClose,
  monthKey,
  profileLabel,
  currency,
  report,
  flow,
  debt,
  colorFor,
}: {
  visible: boolean;
  onClose: () => void;
  monthKey: string;
  profileLabel: string;
  currency: string;
  report: SpendingReport;
  flow: MonthFlow;
  debt: DebtBalance | null;
  colorFor: (category: string) => string;
}) {
  const { colors } = useTheme();
  const tile = (label: string, value: string, id: string) => (
    <View key={id} style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`personal-report-${id}`}>
      <Text style={[type.labelSm, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[type.titleMd, { color: colors.text }]}>{value}</Text>
    </View>
  );
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      hideDone
      title={`${debt ? 'Debt Report' : 'Spending Report'} · ${monthKey}`}
      subtitle={debt ? `${profileLabel} · opening → closing` : `${profileLabel} · where it went`}
      testID="personal-report-sheet"
    >
      <ScrollView style={styles.scroll}>
        <View style={styles.grid}>
          {debt
            ? [
                tile('Brought forward', money(debt.broughtForwardMinor, currency), 'brought-forward'),
                tile('New charges', money(debt.chargesMinor, currency), 'charges'),
                tile('Paid this month', money(debt.paymentsMinor, currency), 'paid'),
                tile('Closing balance', money(debt.closingMinor, currency), 'closing'),
              ]
            : [
                ...(flow.earnedMinor > 0 ? [tile('Earned', money(flow.earnedMinor, currency), 'earned'), tile('Left over', money(flow.netMinor, currency), 'left')] : []),
                tile('Total spent', money(report.totalMinor, currency), 'total'),
                tile('Categories', String(report.categories.length), 'count'),
                tile('Largest category', report.largestCategory ?? '—', 'largest'),
                tile('Avg per category', money(report.avgPerCategoryMinor, currency), 'avg'),
              ]}
        </View>
        {!debt && report.categories.length === 0 ? (
          <Text style={[type.bodyMd, { color: colors.textMuted }]}>No routed spending recorded for this month.</Text>
        ) : null}
        {!debt && report.categories.length > 0 ? (
          <View style={styles.block}>
            <Text style={[type.titleMd, { color: colors.text }]}>Category breakdown</Text>
            {report.categories.map((c, i) => (
              <View key={c.category} testID={`personal-report-row-${i}`}>
                <View style={styles.rowTop}>
                  <Text style={[type.bodyMd, { color: colors.text }]}>{`${c.category} · ${c.count} txn${c.count === 1 ? '' : 's'}`}</Text>
                  <Text style={[type.monoSm, { color: colors.text }]}>{`${money(c.amountMinor, currency)} ${c.percent}%`}</Text>
                </View>
                <View style={[styles.track, { backgroundColor: colors.surfaceHigh }]}>
                  <View style={{ width: `${c.percent}%`, height: '100%', backgroundColor: colorFor(c.category) }} />
                </View>
              </View>
            ))}
          </View>
        ) : null}
        {!debt && report.topMerchants.length > 0 ? (
          <View style={styles.block}>
            <Text style={[type.titleMd, { color: colors.text }]}>Top merchants</Text>
            {report.topMerchants.map((m, i) => (
              <View key={m.merchant} style={styles.rowTop} testID={`personal-report-merchant-${i}`}>
                <Text style={[type.bodyMd, { color: colors.text }]}>{m.merchant}</Text>
                <Text style={[type.monoSm, { color: colors.text }]}>{money(m.amountMinor, currency)}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 460 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm, marginBottom: tokens.spacing.md },
  tile: { minWidth: '47%', flexGrow: 1, borderRadius: tokens.radius.md, borderWidth: 1, padding: tokens.spacing.sm, gap: tokens.spacing.xs },
  block: { gap: tokens.spacing.sm, marginBottom: tokens.spacing.md },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', gap: tokens.spacing.sm },
  track: { height: tokens.spacing.sm, borderRadius: tokens.radius.pill, overflow: 'hidden', marginTop: tokens.spacing.xs },
});
