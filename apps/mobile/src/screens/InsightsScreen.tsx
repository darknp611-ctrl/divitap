import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  asRecurringRule,
  computeCategoryBreakdown,
  csvFileName,
  detectSubscriptions,
  monthFlows,
  profileCsv,
  profileReport,
  stackMonths,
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
import { FlowTiles, MonthStacks } from '../components/charts/charts';
import { ScreenHeader } from '../components/ScreenHeader';
import { t, useT } from '../i18n';
import { reportError } from '../observability';
import type { AppDataSnapshot } from '../types/navigation';
import { currentMonthKey } from '../utils/formatting';
import { plainMoney } from '../utils/money';
import { trailingMonthKeys } from '../utils/personalView';
import { reportTheme } from '../utils/reportTheme';
import { shareCsv } from '../utils/shareCsv';
import { reportWords, shareReport } from '../utils/shareReport';

export interface InsightsScreenProps {
  data: AppDataSnapshot;
  /** Only this profile's values. Null: All Profiles, counted like the Personal page does. */
  spaceId: string | null;
  onBack: () => void;
  /** Free plan: the monthly trend chart is a Premium feature; show an Upgrade card instead. */
  chartLocked?: boolean;
  onUpgrade?: () => void;
}

const REPORT_SPANS = [
  { months: 1, key: 'repThisMonth' },
  { months: 6, key: 'charts6' },
  { months: 12, key: 'charts12' },
] as const;

export function InsightsScreen({ data, spaceId, onBack, chartLocked, onUpgrade }: InsightsScreenProps) {
  const tr = useT();
  const { colors } = useTheme();
  const [monthKey] = useState(() => currentMonthKey());
  const space = data.personalSpaces.find((s) => s.id === spaceId) ?? null;
  const defaultCurrency = space?.currency ?? data.homeCurrency;
  const entries = useMemo(() => {
    const ids = new Set(space ? [space.id] : data.personalSpaces.filter((s) => s.kind !== 'debt').map((s) => s.id));
    return data.personalEntries.filter((e) => ids.has(e.spaceId));
  }, [data.personalEntries, data.personalSpaces, space]);
  const [selectedCurrency, setSelectedCurrency] = useState(defaultCurrency);
  const [reportSpan, setReportSpan] = useState<1 | 6 | 12>(6);
  const [reportNote, setReportNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // In a debt profile what comes in is a payment towards it, not money earned.
  const isDebt = space?.kind === 'debt';

  const currencies = useMemo(() => {
    const set = new Set<string>([defaultCurrency]);
    for (const e of entries) set.add(e.currency.toUpperCase());
    return Array.from(set);
  }, [entries, defaultCurrency]);
  const money = (minor: number) => plainMoney(minor, selectedCurrency);

  const partsOf = (key: string) => computeCategoryBreakdown(entries, [], data.currentUserId, key, selectedCurrency);
  const trendKeys = trailingMonthKeys(monthKey, 6);
  const trend = stackMonths(trendKeys.map((key) => ({ monthKey: key, parts: partsOf(key) })));
  const flows = monthFlows(entries, trendKeys, selectedCurrency);

  // Recurring rules belong to groups and friends, not to one profile.
  const subscriptions = useMemo(() => {
    const ids = new Set(entries.map((e) => e.spaceId));
    const personal = data.personalRecurring.filter((r) => r.kind === 'expense' && ids.has(r.spaceId)).map(asRecurringRule);
    return detectSubscriptions(entries, space ? personal : [...personal, ...data.recurringRules]);
  }, [data.personalRecurring, data.recurringRules, entries, space]);

  const reportMonths = trailingMonthKeys(monthKey, reportSpan);
  const profileName = space?.name ?? tr('uiAllProfiles');
  /** Runs an export that returns false when there was nothing in it. */
  const runExport = async (action: () => Promise<boolean>) => {
    setBusy(true);
    setReportNote(null);
    try {
      if (!(await action())) setReportNote(t(data.locale, 'repEmpty'));
    } catch (err) {
      reportError(err, 'export-profile-report');
      setReportNote(t(data.locale, 'repFailed'));
    } finally {
      setBusy(false);
    }
  };
  const handleExportCsv = () =>
    runExport(async () => {
      const csv = profileCsv(entries, reportMonths, selectedCurrency);
      if (csv !== null) await shareCsv(csvFileName(profileName, new Date()), csv);
      return csv !== null;
    });
  const handleExportPdf = () =>
    runExport(async () => {
      const words = reportWords(data.locale);
      const doc = profileReport({
        ...words,
        text: isDebt ? { ...words.text, earned: t(data.locale, 'chartsPaid'), spent: t(data.locale, 'repCharged'), left: t(data.locale, 'repDebtChange') } : words.text,
        theme: reportTheme,
        title: profileName,
        currency: selectedCurrency,
        money: (minor, currency) => `${minor < 0 ? '-' : ''}${plainMoney(minor, currency)}`,
        entries,
        months: reportMonths,
        debt: isDebt,
      });
      if (doc !== null) await shareReport(csvFileName(profileName, new Date()).replace(/\.csv$/, '.pdf'), doc);
      return doc !== null;
    });

  return (
    <View style={styles.root} testID="insights-screen">
      <ScreenHeader
        title={t(data.locale, 'insightsTitle')}
        subtitle={`${space?.name ?? tr('uiAllProfiles')} • ${monthKey}`}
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

        {isDebt ? null : (
          <Card testID="insights-flow-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{`${t(data.locale, 'trendTitle')} (${monthKey})`}</Text>
            <FlowTiles flow={flows[flows.length - 1]} money={money} locale={data.locale} testID="insights-flow" />
          </Card>
        )}

        {chartLocked ? (
          <Card testID="insights-trend-locked-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t(data.locale, 'monthlyTrendTitle')}
            </Text>
            <Text style={[styles.caption, { color: colors.textMuted }]}>{tr('uiChartViewIsPartOfDivitap')}</Text>
            <Button
              label={tr('uiUpgrade')}
              variant="secondary"
              testID="insights-trend-upgrade-btn"
              accessibilityLabel={tr('uiUpgradeToDivitapPremium')}
              onPress={() => onUpgrade?.()}
            />
          </Card>
        ) : (
        <Card testID="insights-trend-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'monthlyTrendTitle')}
          </Text>
          <Text style={[styles.caption, { color: colors.textMuted }]}>{t(data.locale, isDebt ? 'chartsTapMonth' : 'flowTapMonth')}</Text>
          <View testID="insights-trend-chart">
            <MonthStacks key={selectedCurrency} months={trend.months} flows={isDebt ? undefined : flows} money={money} locale={data.locale} testID="insights-trend-item" />
          </View>
        </Card>
        )}

        <Card testID="insights-subscriptions-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'subscriptionsTitle')}
          </Text>
          {subscriptions.length === 0 ? (
            <EmptyState
              title={tr('uiNoRecurringSubscriptionsDetected')}
              description={tr('uiActiveRecurringRulesOrRepeatedMerchant')}
              testID="insights-subscriptions-empty"
            />
          ) : (
            subscriptions.map((sub, idx) => (
              <ListItem
                key={`${sub.normalizedMerchant}-${sub.currency}`}
                title={sub.displayName}
                subtitle={`${sub.cadence} • ${
                  sub.source === 'recurring_rule' ? tr('uiRecurringRule') : tr('ui0xDetected', sub.occurrences)
                }`}
                testID={`insights-subscription-item-${idx}`}
                right={<Amount amountMinor={sub.monthlyEquivalentMinor} currency={sub.currency} />}
              />
            ))
          )}
        </Card>

        <Card testID="insights-reports-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t(data.locale, 'repTitle')}</Text>
          <Text style={[styles.caption, styles.hint, { color: colors.textMuted }]}>{t(data.locale, 'repHintProfile')}</Text>
          <View style={styles.chipRow}>
            {REPORT_SPANS.map((r) => (
              <Chip
                key={r.months}
                label={t(data.locale, r.key)}
                tone="primary"
                selected={reportSpan === r.months}
                testID={`insights-report-span-${r.months}`}
                onPress={() => setReportSpan(r.months)}
              />
            ))}
          </View>
          <View style={styles.btnStack}>
            <Button
              label={t(data.locale, chartLocked ? 'repPdfLocked' : 'repPdf')}
              disabled={busy}
              testID="insights-export-pdf-btn"
              onPress={() => (chartLocked ? onUpgrade?.() : void handleExportPdf())}
            />
            <Button
              label={t(data.locale, 'repCsv')}
              variant="secondary"
              disabled={busy}
              testID="insights-export-csv-btn"
              onPress={() => void handleExportCsv()}
            />
          </View>
          {reportNote ? (
            <Text style={[styles.preview, { color: colors.textMuted }]} accessibilityLiveRegion="polite" testID="insights-export-note">{reportNote}</Text>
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
  hint: {
    marginBottom: tokens.spacing.sm,
  },
  btnStack: {
    gap: tokens.spacing.sm,
  },
  preview: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.sm,
  },
});
