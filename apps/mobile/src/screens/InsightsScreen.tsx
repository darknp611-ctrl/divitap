import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  computeCategoryBreakdown,
  computeMonthlySpendSeries,
  detectSubscriptions,
  generateReimbursementCsv,
  generateReimbursementPdf,
  type ReimbursementStatus,
} from '@divitap/core';
import {
  Amount,
  Button,
  Card,
  Chip,
  EmptyState,
  ListItem,
  tokens,
  useTheme,
} from '@divitap/ui';
import { ScreenHeader } from '../components/ScreenHeader';
import { t } from '../i18n';
import type { AppDataSnapshot } from '../types/navigation';
import { currentMonthKey } from '../utils/formatting';

export interface InsightsScreenProps {
  data: AppDataSnapshot;
  onBack: () => void;
  /** Free plan: the monthly trend chart is a Premium feature; show an Upgrade card instead. */
  chartLocked?: boolean;
  onUpgrade?: () => void;
}

const REPORT_FILTERS: ReadonlyArray<'all' | ReimbursementStatus> = [
  'all',
  'awaiting_payment',
  'reimbursed',
];

function buildRecentMonthKeys(anchorMonthKey: string, count: number): string[] {
  const [yStr, mStr] = anchorMonthKey.split('-');
  let year = Number.parseInt(yStr, 10);
  let month = Number.parseInt(mStr, 10);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return [anchorMonthKey];
  }
  const result: string[] = [];
  for (let i = 0; i < count; i += 1) {
    result.unshift(`${year}-${String(month).padStart(2, '0')}`);
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return result;
}

export function InsightsScreen({ data, onBack, chartLocked, onUpgrade }: InsightsScreenProps) {
  const { colors } = useTheme();
  const [monthKey] = useState(() => currentMonthKey());
  const defaultCurrency = data.personalSpaces[0]?.currency ?? data.homeCurrency;
  const [selectedCurrency, setSelectedCurrency] = useState(defaultCurrency);
  const [reportFilter, setReportFilter] = useState<'all' | ReimbursementStatus>('all');
  const [exportPreview, setExportPreview] = useState<string | null>(null);

  const currencies = useMemo(() => {
    const set = new Set<string>([defaultCurrency]);
    for (const s of data.personalSpaces) set.add(s.currency.toUpperCase());
    for (const e of data.personalEntries) set.add(e.currency.toUpperCase());
    return Array.from(set);
  }, [data.personalEntries, data.personalSpaces, defaultCurrency]);

  const categoryBreakdown = useMemo(
    () =>
      computeCategoryBreakdown(
        data.personalEntries,
        data.ledgerEntries,
        data.currentUserId,
        monthKey,
        selectedCurrency
      ),
    [data.currentUserId, data.ledgerEntries, data.personalEntries, monthKey, selectedCurrency]
  );

  const trendKeys = useMemo(() => buildRecentMonthKeys(monthKey, 4), [monthKey]);

  const monthlySeries = useMemo(
    () =>
      computeMonthlySpendSeries(
        data.personalEntries,
        data.ledgerEntries,
        data.currentUserId,
        trendKeys,
        selectedCurrency
      ),
    [data.currentUserId, data.ledgerEntries, data.personalEntries, selectedCurrency, trendKeys]
  );

  const maxTrendMinor = useMemo(
    () => Math.max(1, ...monthlySeries.map((pt) => pt.totalMinor)),
    [monthlySeries]
  );

  const subscriptions = useMemo(
    () => detectSubscriptions(data.personalEntries, data.recurringRules),
    [data.personalEntries, data.recurringRules]
  );

  const handleExportCsv = () => {
    const result = generateReimbursementCsv(data.personalEntries, monthKey, reportFilter);
    setExportPreview(
      `CSV (${result.itemCount} item(s)):\n${result.csv.slice(0, 420)}`
    );
  };

  const handleExportPdf = () => {
    const result = generateReimbursementPdf(
      data.personalEntries,
      monthKey,
      data.currentUserName
    );
    const headerLine = result.pdfContent.split('\n')[0] ?? '%PDF-1.4';
    setExportPreview(
      `${headerLine} • ${result.itemCount} item(s) • ${result.pdfContent.length} bytes`
    );
  };

  return (
    <View style={styles.root} testID="insights-screen">
      <ScreenHeader
        title={t(data.locale, 'insightsTitle')}
        subtitle={`${monthKey} • ${selectedCurrency}`}
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={styles.container}>
        {currencies.length > 1 ? (
          <View style={styles.chipRow}>
            {currencies.map((cur) => (
              <Chip
                key={cur}
                label={cur}
                selected={selectedCurrency === cur}
                testID={`insights-currency-${cur}`}
                onPress={() => setSelectedCurrency(cur)}
              />
            ))}
          </View>
        ) : null}

        <Card testID="insights-category-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'categoryChartTitle')} ({monthKey})
          </Text>
          {categoryBreakdown.length === 0 ? (
            <EmptyState
              title="No spend data this month"
              description="Add a personal or shared expense to view category breakdown."
              testID="insights-category-empty"
            />
          ) : (
            <View style={styles.chartList}>
              {categoryBreakdown.map((pt, idx) => (
                <View key={pt.category} style={styles.barItem} testID={`insights-category-row-${idx}`}>
                  <View style={styles.barHeader}>
                    <Text style={[styles.barLabel, { color: colors.text }]}>
                      {pt.category} ({pt.percentOfTotal}%)
                    </Text>
                    <Amount amountMinor={pt.amountMinor} currency={pt.currency} />
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: colors.primarySoft }]}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          backgroundColor: colors.primaryFill,
                          width: `${Math.max(4, pt.percentOfTotal)}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>

        {chartLocked ? (
          <Card testID="insights-trend-locked-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t(data.locale, 'monthlyTrendTitle')}
            </Text>
            <Text style={[styles.caption, { color: colors.textMuted }]}>
              Chart view is part of DiviTap Premium.
            </Text>
            <Button
              label="Upgrade"
              variant="secondary"
              testID="insights-trend-upgrade-btn"
              accessibilityLabel="Upgrade to DiviTap Premium"
              onPress={() => onUpgrade?.()}
            />
          </Card>
        ) : (
        <Card testID="insights-trend-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'monthlyTrendTitle')}
          </Text>
          <View style={styles.trendColumns} testID="insights-trend-chart">
            {monthlySeries.map((pt, idx) => {
              const barHeight =
                pt.totalMinor <= 0
                  ? tokens.spacing.xs
                  : Math.max(
                      tokens.spacing.sm,
                      Math.round((pt.totalMinor / maxTrendMinor) * (tokens.spacing.xxl * 2))
                    );
              return (
                <View key={pt.monthKey} style={styles.trendCol} testID={`insights-trend-item-${idx}`}>
                  <View style={styles.trendBarWrap}>
                    <View
                      style={[
                        styles.trendBar,
                        {
                          height: barHeight,
                          backgroundColor: pt.totalMinor > 0 ? colors.primary : colors.border,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.caption, { color: colors.textMuted }]}>
                    {pt.monthKey.slice(2)}
                  </Text>
                  <Amount amountMinor={pt.totalMinor} currency={pt.currency} />
                </View>
              );
            })}
          </View>
        </Card>
        )}

        <Card testID="insights-subscriptions-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'subscriptionsTitle')}
          </Text>
          {subscriptions.length === 0 ? (
            <EmptyState
              title="No recurring subscriptions detected"
              description="Active recurring rules or repeated merchant charges appear here."
              testID="insights-subscriptions-empty"
            />
          ) : (
            subscriptions.map((sub, idx) => (
              <ListItem
                key={`${sub.normalizedMerchant}-${sub.currency}`}
                title={sub.displayName}
                subtitle={`${sub.cadence} • ${
                  sub.source === 'recurring_rule' ? 'Recurring rule' : `${sub.occurrences}x detected`
                }`}
                testID={`insights-subscription-item-${idx}`}
                right={<Amount amountMinor={sub.monthlyEquivalentMinor} currency={sub.currency} />}
              />
            ))
          )}
        </Card>

        <Card testID="insights-reports-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'insightsTitle')} ({monthKey})
          </Text>
          <View style={styles.chipRow}>
            {REPORT_FILTERS.map((f) => (
              <Chip
                key={f}
                label={f}
                selected={reportFilter === f}
                testID={`insights-report-filter-${f}`}
                onPress={() => setReportFilter(f)}
              />
            ))}
          </View>
          <View style={styles.btnStack}>
            <Button
              label={t(data.locale, 'exportReimburseCsvBtn')}
              variant="secondary"
              testID="insights-export-csv-btn"
              onPress={handleExportCsv}
            />
            <Button
              label={t(data.locale, 'exportReimbursePdfBtn')}
              testID="insights-export-pdf-btn"
              onPress={handleExportPdf}
            />
          </View>
          {exportPreview ? (
            <Text
              style={[styles.preview, { color: colors.textMuted }]}
              testID="insights-export-preview"
            >
              {exportPreview}
            </Text>
          ) : null}
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    marginBottom: tokens.spacing.sm,
  },
  chartList: {
    gap: tokens.spacing.sm,
  },
  barItem: {
    gap: tokens.spacing.xs,
  },
  barHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  barLabel: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.medium,
  },
  barTrack: {
    height: tokens.spacing.sm,
    borderRadius: tokens.radius.sm,
    overflow: 'hidden',
  },
  barFill: {
    height: tokens.spacing.sm,
    borderRadius: tokens.radius.sm,
  },
  trendColumns: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: tokens.spacing.sm,
  },
  trendCol: {
    flex: 1,
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  trendBarWrap: {
    height: tokens.spacing.xxl * 2,
    justifyContent: 'flex-end',
    alignItems: 'center',
    width: '100%',
  },
  trendBar: {
    width: tokens.spacing.xl,
    borderRadius: tokens.radius.sm,
  },
  caption: {
    fontSize: tokens.typography.sizes.caption,
  },
  btnStack: {
    gap: tokens.spacing.sm,
  },
  preview: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.sm,
  },
});
