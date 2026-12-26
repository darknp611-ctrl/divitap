import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { memberSpend, monthKeyOf, monthWeeks, spendMonths, stackMonths, weekdaySpend, type LedgerEntry } from '@divitap/core';
import { Button, tokens, type, useTheme } from '@divitap/ui';
import { t, type AppLocale, useT } from '../../i18n';
import { plainMoney, plainSymbol } from '../../utils/money';
import { trailingMonthKeys } from '../../utils/personalView';
import { useBackToClose } from '../../utils/useBackToClose';
import { Icon } from '../Icon';
import { CategoryRows, ChartCard, MemberBars, monthName, MonthStacks, WeekHeat } from './charts';

/** Premium: where a group's money goes, in the group's currency. */
export function GroupCharts({ expenses, currency, nameOf, locale }: {
  /** Not deleted, latest version of each. */
  expenses: readonly LedgerEntry[];
  currency: string;
  nameOf: (id: string) => string;
  locale: AppLocale;
}) {
  const tr = useT();
  const { colors } = useTheme();
  /** The last 6 or 12 months, or one month such as '2026-10'. */
  const [span, setSpan] = useState<6 | 12 | string>(6);
  const [menuOpen, setMenuOpen] = useState(false);
  useBackToClose(menuOpen, setMenuOpen);
  const [barBottom, setBarBottom] = useState(0);
  const oneMonth = typeof span === 'string';
  const money = (minor: number) => plainMoney(minor, currency);
  const view = useMemo(() => {
    const counted = expenses.filter((e) => e.currency === currency);
    if (counted.length === 0) return null;
    // Ends at the latest expense, so an old group still shows something.
    const keys = typeof span === 'string' ? [span] : trailingMonthKeys(monthKeyOf(counted.reduce((last, e) => Math.max(last, e.createdAtMs), 0)), span);
    const inSpan = counted.filter((e) => keys.includes(monthKeyOf(e.createdAtMs)));
    if (inSpan.length === 0) return null;
    const weeks = typeof span === 'string' ? monthWeeks(span) : null;
    const { months, order } = stackMonths(spendMonths(inSpan, weeks?.months ?? keys, weeks?.keyOf));
    const totalMinor = inSpan.reduce((acc, e) => acc + e.amountMinor, 0);
    const started = months.findIndex((m) => m.totalMinor > 0);
    return {
      months,
      count: inSpan.length,
      choices: [...new Set(counted.map((e) => monthKeyOf(e.createdAtMs)))].sort().reverse(),
      totalMinor,
      averageMinor: Math.round(totalMinor / (months.length - started)),
      biggest: inSpan.reduce((top, e) => (e.amountMinor > top.amountMinor ? e : top)),
      byCategory: order
        .map((category) => ({ category, amountMinor: months.reduce((acc, m) => acc + (m.parts.find((p) => p.category === category)?.amountMinor ?? 0), 0) }))
        .sort((a, b) => b.amountMinor - a.amountMinor),
      members: memberSpend(inSpan),
      days: weekdaySpend(inSpan),
    };
  }, [currency, expenses, span]);
  const partial = expenses.some((e) => e.currency !== currency);
  const partialNote = partial ? (
    <Text style={[type.bodySm, { color: colors.textMuted }]} testID="group-charts-one-currency">
      {t(locale, 'chartsOneCurrency').replace('{currency}', `${currency} (${plainSymbol(currency)})`)}
    </Text>
  ) : null;

  if (!view) {
    return (
      <View style={styles.wrap} testID="group-charts">
        <Text style={[type.bodyMd, { color: colors.textMuted }]}>{t(locale, 'chartsEmpty')}</Text>
        {partialNote}
      </View>
    );
  }
  const stat = (label: string, value: string, sub: string | null, id: string) => (
    <View style={[styles.stat, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]} accessible testID={`group-charts-${id}`}>
      <Text style={[type.bodySm, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[type.headlineSm, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {sub ? <Text style={[type.bodySm, { color: colors.textMuted }]} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
  return (
    <View style={styles.wrap} testID="group-charts">
      <View onLayout={(e) => setBarBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)} style={[styles.spans, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {([6, 12] as const).map((n) => (
          <Pressable
            key={n}
            accessibilityRole="tab"
            accessibilityState={{ selected: span === n }}
            onPress={() => setSpan(n)}
            style={[styles.span, span === n && { backgroundColor: colors.primaryFill }]}
            testID={`group-charts-span-${n}`}
          >
            <Text style={[type.labelLg, { color: span === n ? colors.onPrimary : colors.textMuted }]}>{t(locale, n === 6 ? 'charts6' : 'charts12')}</Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: oneMonth, expanded: menuOpen }}
          onPress={() => setMenuOpen((v) => !v)}
          style={[styles.span, styles.monthSpan, oneMonth && { backgroundColor: colors.primaryFill }]}
          testID="group-charts-month-btn"
        >
          <Text style={[type.labelLg, styles.shrink, { color: oneMonth ? colors.onPrimary : colors.textMuted }]} numberOfLines={1}>
            {typeof span === 'string' ? monthName(span, locale, 'short', true) : t(locale, 'chartsMonth')}
          </Text>
          <Icon name="expand-more" size={18} color={oneMonth ? colors.onPrimary : colors.textMuted} />
        </Pressable>
      </View>
      {stat(t(locale, 'chartsTotal'), money(view.totalMinor), null, 'total')}
      <View style={styles.row}>
        {oneMonth ? stat(t(locale, 'chartsCount'), String(view.count), null, 'count') : stat(t(locale, 'chartsAverage'), money(view.averageMinor), null, 'average')}
        {stat(t(locale, 'chartsBiggest'), money(view.biggest.amountMinor), view.biggest.description, 'biggest')}
      </View>
      <ChartCard title={t(locale, 'chartsOverTime')} hint={t(locale, oneMonth ? 'chartsTapWeek' : 'chartsTapMonth')} testID="group-charts-months-card">
        <MonthStacks
          key={span}
          months={view.months}
          titleOf={typeof span === 'string' ? (days, form) => (form === 'short' ? days : `${days} ${monthName(span, locale, 'long')}`) : undefined}
          money={money}
          locale={locale}
          testID="group-charts-month"
        />
      </ChartCard>
      <ChartCard title={t(locale, 'chartsWho')} hint={t(locale, 'chartsWhoHint')} testID="group-charts-members-card">
        <MemberBars members={view.members} nameOf={nameOf} money={money} locale={locale} />
      </ChartCard>
      <ChartCard title={t(locale, 'chartsWhere')} testID="group-charts-categories-card">
        <CategoryRows parts={view.byCategory} money={money} testID="group-charts-category" />
      </ChartCard>
      <ChartCard title={t(locale, 'chartsDays')} testID="group-charts-days-card">
        <WeekHeat key={span} days={view.days} money={money} locale={locale} />
      </ChartCard>
      {partialNote}
      {menuOpen ? (
        <>
          <Pressable accessibilityLabel={tr('uiClose')} onPress={() => setMenuOpen(false)} style={[StyleSheet.absoluteFill, styles.menuBack]} testID="group-charts-menu-close" />
          <View style={[styles.menu, { top: barBottom + tokens.spacing.xs, backgroundColor: colors.surfaceLow, borderColor: colors.border }]} testID="group-charts-month-menu">
            <ScrollView nestedScrollEnabled style={styles.menuScroll}>
              {view.choices.map((m) => (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityState={{ selected: m === span }}
                  onPress={() => {
                    setSpan(m);
                    setMenuOpen(false);
                  }}
                  style={[styles.menuItem, m === span && { backgroundColor: colors.primaryContainer }]}
                  testID={`group-charts-month-option-${m}`}
                >
                  <Text style={[type.bodyMd, { color: m === span ? colors.primary : colors.text }]}>{monthName(m, locale, 'long', true)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </>
      ) : null}
    </View>
  );
}

/** Made-up heights: a hint of the chart, not anyone's data. */
const SAMPLE = [0.35, 0.6, 0.45, 0.85, 0.55, 1];

export function GroupChartsLocked({ locale, onUpgrade }: { locale: AppLocale; onUpgrade: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.locked, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]} testID="group-charts-locked">
      <View style={styles.sample} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {SAMPLE.map((h, i) => (
          <View key={i} style={[styles.sampleBar, { height: 96 * h }]}>
            <View style={{ flex: 2, backgroundColor: colors.chartSecondary }} />
            <View style={{ flex: 1, backgroundColor: colors.mint }} />
          </View>
        ))}
      </View>
      <View style={styles.lockedTitle}>
        <Icon name="bar-chart" size={20} color={colors.primary} />
        <Text accessibilityRole="header" style={[type.headlineSm, styles.shrink, { color: colors.text }]}>{t(locale, 'chartsLockedTitle')}</Text>
      </View>
      <Text style={[type.bodyMd, { color: colors.textMuted }]}>{t(locale, 'chartsLockedBody')}</Text>
      <Button label={t(locale, 'chartsUpgrade')} onPress={onUpgrade} testID="group-charts-upgrade-btn" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.spacing.sm + tokens.spacing.xs },
  row: { flexDirection: 'row', gap: tokens.spacing.sm + tokens.spacing.xs },
  stat: { flexGrow: 1, flexBasis: 0, borderWidth: 1, borderRadius: tokens.radius.lg, paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.sm + tokens.spacing.xs },
  spans: { flexDirection: 'row', alignSelf: 'flex-start', borderWidth: 1, borderRadius: tokens.radius.pill, padding: tokens.spacing.xs },
  span: { minHeight: 36, justifyContent: 'center', paddingHorizontal: tokens.spacing.md, borderRadius: tokens.radius.pill },
  monthSpan: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs, flexShrink: 1 },
  menu: { position: 'absolute', left: 0, minWidth: 220, borderWidth: 1, borderRadius: tokens.radius.md, padding: tokens.spacing.xs, zIndex: 2, elevation: 8 },
  menuBack: { zIndex: 1 },
  menuScroll: { maxHeight: 264 },
  menuItem: { minHeight: 44, justifyContent: 'center', paddingHorizontal: tokens.spacing.md, borderRadius: tokens.radius.sm },
  locked: { borderWidth: 1, borderRadius: tokens.radius.lg, padding: tokens.spacing.lg, gap: tokens.spacing.md },
  lockedTitle: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  shrink: { flexShrink: 1 },
  sample: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 96, opacity: 0.35 },
  sampleBar: { width: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4, overflow: 'hidden', gap: 2 },
});
