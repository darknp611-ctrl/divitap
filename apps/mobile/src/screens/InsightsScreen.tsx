import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  computeCategoryBreakdown,
  detectSubscriptions,
  generateReimbursementCsv,
  generateReimbursementPdf,
  stackMonths,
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
import { CategoryRows, MonthStacks } from '../components/charts/charts';
import { ScreenHeader } from '../components/ScreenHeader';
import { t } from '../i18n';
import type { AppDataSnapshot } from '../types/navigation';
import { currentMonthKey } from '../utils/formatting';
import { plainMoney } from '../utils/money';
import { trailingMonthKeys } from '../utils/personalView';

export interface InsightsScreenProps {
  data: AppDataSnapshot;
  /** Only this profile's values. Null: All Profiles, counted like the Personal page does. */
  spaceId: string | null;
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

export function InsightsScreen({ data, spaceId, onBack, chartLocked, onUpgrade }: InsightsScreenProps) {
  const { colors } = useTheme();
  const [monthKey] = useState(() => currentMonthKey());
  const space = data.personalSpaces.find((s) => s.id === spaceId) ?? null;
  const defaultCurrency = space?.currency ?? data.homeCurrency;
  const entries = useMemo(() => {
    const ids = new Set(space ? [space.id] : data.personalSpaces.filter((s) => s.kind !== 'debt').map((s) => s.id));
    return data.personalEntries.filter((e) => ids.has(e.spaceId));
  }, [data.personalEntries, data.personalSpaces, space]);
  const [selectedCurrency, setSelectedCurrency] = useState(defaultCurrency);
  const [reportFilter, setReportFilter] = useState<'all' | ReimbursementStatus>('all');
  const [exportPreview, setExportPreview] = useState<string | null>(null);

  const currencies = useMemo(() => {
    const set = new Set<string>([defaultCurrency]);
    for (const e of entries) set.add(e.currency.toUpperCase());
    return Array.from(set);
  }, [entries, defaultCurrency]);
  const money = (minor: number) => plainMoney(minor, selectedCurrency);

  const partsOf = (key: string) => computeCategoryBreakdown(entries, [], data.currentUserId, key, selectedCurrency);
  const categoryBreakdown = partsOf(monthKey);
  const trend = stackMonths(trailingMonthKeys(monthKey, 6).map((key) => ({ monthKey: key, parts: partsOf(key) })));

  // Recurring rules belong to groups and friends, not to one profile.
  const subscriptions = useMemo(
    () => detectSubscriptions(entries, space ? [] : data.recurringRules),
    [data.recurringRules, entries, space]
  );

  const handleExportCsv = () => {
    const result = generateReimbursementCsv(entries, monthKey, reportFilter);
    setExportPreview(
      `CSV (${result.itemCount} item(s)):\n${result.csv.slice(0, 420)}`
    );
  };

  const handleExportPdf = () => {
    const result = generateReimbursementPdf(
      entries,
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
        subtitle={`${space?.name ?? 'All Profiles'} • ${monthKey}`}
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
              description="Add an expense to this profile to view category breakdown."
              testID="insights-category-empty"
            />
          ) : (
            <CategoryRows parts={categoryBreakdown} money={money} testID="insights-category-row" />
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
          <View testID="insights-trend-chart">
            <MonthStacks key={selectedCurrency} months={trend.months} money={money} locale={data.locale} testID="insights-trend-item" />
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
