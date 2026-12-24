import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import type { MemberSpend, MonthStack, SpendPart } from '@divitap/core';
import { tokens, type, useTheme } from '@divitap/ui';
import { t, type AppLocale } from '../../i18n';
import { withAlpha } from '../../utils/color';
import { categoryTone } from '../../utils/personalView';

const PLOT_HEIGHT = 150;
/** Room between two fills, in the colour of the card behind them. */
const GAP = 2;

type Money = (minor: number) => string;

/** The same colour for a category in every chart of the app. */
export function useCategoryColor(): (category: string) => string {
  const { colors, categories } = useTheme();
  return (category) =>
    category === 'Other' ? colors.outlineMuted : categoryTone(category, categories, { mint: colors.mint, indigo: colors.chartSecondary, coral: colors.owe });
}

export const monthName = (monthKey: string, locale: AppLocale, month: 'narrow' | 'short' | 'long', withYear = false): string => {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month, ...(withYear ? { year: 'numeric' as const } : {}) });
};

export function ChartCard({ title, hint, children, testID }: { title: string; hint?: string; children: React.ReactNode; testID: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]} testID={testID}>
      <View>
        <Text accessibilityRole="header" style={[type.titleMd, { color: colors.text }]}>{title}</Text>
        {hint ? <Text style={[type.bodySm, { color: colors.textMuted }]}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** Coloured rows: name, share of the total, amount and a bar. Biggest first. */
export function CategoryRows({ parts, money, testID }: { parts: readonly SpendPart[]; money: Money; testID: string }) {
  const { colors } = useTheme();
  const colorOf = useCategoryColor();
  const total = parts.reduce((acc, p) => acc + p.amountMinor, 0);
  const top = Math.max(1, ...parts.map((p) => p.amountMinor));
  return (
    <View style={styles.rows}>
      {parts.map((p, idx) => (
        <View key={p.category} style={styles.catRow} accessible testID={`${testID}-${idx}`}>
          <View style={styles.between}>
            <View style={styles.name}>
              <View style={[styles.dot, { backgroundColor: colorOf(p.category) }]} />
              <Text style={[type.bodyMd, styles.shrink, { color: colors.text }]} numberOfLines={1}>{p.category}</Text>
              <Text style={[type.bodySm, { color: colors.textMuted }]}>{total > 0 ? `${Math.round((p.amountMinor * 100) / total)}%` : ''}</Text>
            </View>
            <Text style={[type.titleMd, { color: colors.text }]}>{money(p.amountMinor)}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: colors.surfaceHigh }]}>
            <View style={[styles.fill, { backgroundColor: colorOf(p.category), width: `${Math.max(2, (p.amountMinor / top) * 100)}%` }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** One column per month, cut up by category. Tapping a month lists what it went on. */
export function MonthStacks({ months, money, locale, testID }: { months: readonly MonthStack[]; money: Money; locale: AppLocale; testID: string }) {
  const { colors, reduceMotion } = useTheme();
  const colorOf = useCategoryColor();
  const [picked, setPicked] = useState<string | null>(null);
  const grow = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(grow, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [grow, reduceMotion]);

  const shown =
    months.find((m) => m.monthKey === picked) ?? [...months].reverse().find((m) => m.totalMinor > 0) ?? months[months.length - 1];
  const max = Math.max(1, ...months.map((m) => m.totalMinor));
  if (!shown) return null;
  return (
    <View style={styles.rows}>
      <View style={styles.between} accessibilityLiveRegion="polite">
        <Text style={[type.bodyMd, { color: colors.textMuted }]}>{monthName(shown.monthKey, locale, 'long', true)}</Text>
        <Text style={[type.headlineSm, { color: colors.text }]} testID={`${testID}-total`}>{money(shown.totalMinor)}</Text>
      </View>
      <View style={styles.plot}>
        {months.map((m, idx) => {
          const on = m.monthKey === shown.monthKey;
          return (
            <Pressable
              key={m.monthKey}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${monthName(m.monthKey, locale, 'long', true)}, ${money(m.totalMinor)}`}
              onPress={() => setPicked(m.monthKey)}
              style={[styles.col, on && { backgroundColor: colors.surfaceHigh }]}
              testID={`${testID}-${idx}`}
            >
              <View style={[styles.colPlot, { borderBottomColor: colors.border }]}>
                <Animated.View
                  style={[
                    styles.stack,
                    { height: m.totalMinor > 0 ? Math.max(4, (m.totalMinor / max) * PLOT_HEIGHT) : 0, transformOrigin: 'bottom', transform: [{ scaleY: grow }] },
                  ]}
                >
                  {m.parts.map((p) => (
                    <View key={p.category} style={{ flexGrow: p.amountMinor, flexBasis: 0, backgroundColor: colorOf(p.category) }} />
                  ))}
                </Animated.View>
              </View>
              <Text style={[type.labelSm, { color: on ? colors.text : colors.textMuted }]} numberOfLines={1}>
                {monthName(m.monthKey, locale, months.length > 6 ? 'narrow' : 'short')}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {shown.parts.length > 0 ? (
        <CategoryRows parts={shown.parts} money={money} testID={`${testID}-part`} />
      ) : (
        <Text style={[type.bodySm, { color: colors.textMuted }]}>{t(locale, 'chartsNothing')}</Text>
      )}
    </View>
  );
}

/** What each person paid next to what they used. */
export function MemberBars({ members, nameOf, money, locale }: {
  members: readonly MemberSpend[];
  nameOf: (id: string) => string;
  money: Money;
  locale: AppLocale;
}) {
  const { colors } = useTheme();
  const series = [
    { key: 'paidMinor' as const, label: t(locale, 'chartsPaid'), color: colors.positiveFill },
    { key: 'shareMinor' as const, label: t(locale, 'chartsShare'), color: colors.chartSecondary },
  ];
  const max = Math.max(1, ...members.flatMap((m) => [m.paidMinor, m.shareMinor]));
  return (
    <View style={styles.rows}>
      <View style={styles.legend}>
        {series.map((s) => (
          <View key={s.key} style={styles.name}>
            <View style={[styles.dot, { backgroundColor: s.color }]} />
            <Text style={[type.bodySm, { color: colors.textMuted }]}>{s.label}</Text>
          </View>
        ))}
      </View>
      {members.map((m, idx) => (
        <View key={m.id} style={styles.catRow} accessible testID={`group-charts-member-${idx}`}>
          <Text style={[type.titleMd, { color: colors.text }]} numberOfLines={1}>{nameOf(m.id)}</Text>
          {series.map((s) => (
            <View key={s.key} style={styles.between} accessibilityLabel={`${s.label} ${money(m[s.key])}`}>
              <View style={styles.barSpace}>
                <View style={[styles.fill, { backgroundColor: s.color, width: `${m[s.key] > 0 ? Math.max(2, (m[s.key] / max) * 100) : 0}%` }]} />
              </View>
              <Text style={[type.bodySm, styles.barValue, { color: colors.text }]}>{money(m[s.key])}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Seven squares, Monday first: the stronger the colour, the more was spent on that day of the week. */
export function WeekHeat({ days, money, locale }: { days: readonly number[]; money: Money; locale: AppLocale }) {
  const { colors } = useTheme();
  const top = days.indexOf(Math.max(...days));
  const [picked, setPicked] = useState<number | null>(null);
  const shown = picked ?? top;
  // 1 January 2024 was a Monday.
  const dayName = (i: number, weekday: 'short' | 'long') => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday });
  return (
    <View style={styles.rows}>
      <View style={styles.between} accessibilityLiveRegion="polite">
        <Text style={[type.bodyMd, { color: colors.textMuted }]}>{dayName(shown, 'long')}</Text>
        <Text style={[type.headlineSm, { color: colors.text }]}>{money(days[shown])}</Text>
      </View>
      <View style={styles.week}>
        {days.map((minor, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityState={{ selected: i === shown }}
            accessibilityLabel={`${dayName(i, 'long')}, ${money(minor)}`}
            onPress={() => setPicked(i)}
            style={styles.day}
            testID={`group-charts-day-${i}`}
          >
            <View
              style={[
                styles.cell,
                { backgroundColor: withAlpha(colors.chartSecondary, 0.08 + 0.92 * (minor / Math.max(1, days[top]))), borderColor: i === shown ? colors.text : colors.border },
              ]}
            />
            <Text style={[type.labelSm, { color: i === shown ? colors.text : colors.textMuted }]} numberOfLines={1}>{dayName(i, 'short')}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: tokens.radius.lg, padding: tokens.spacing.md, gap: tokens.spacing.md },
  rows: { gap: tokens.spacing.sm + tokens.spacing.xs },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacing.sm },
  name: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs + 2, flexShrink: 1 },
  shrink: { flexShrink: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  catRow: { gap: tokens.spacing.xs },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  plot: { flexDirection: 'row' },
  col: { flex: 1, alignItems: 'center', gap: tokens.spacing.xs, paddingVertical: tokens.spacing.xs, borderRadius: tokens.radius.sm },
  colPlot: { height: PLOT_HEIGHT, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 1 },
  stack: { width: '56%', maxWidth: 24, flexDirection: 'column-reverse', gap: GAP, borderTopLeftRadius: 4, borderTopRightRadius: 4, overflow: 'hidden' },
  legend: { flexDirection: 'row', gap: tokens.spacing.md },
  barSpace: { flex: 1 },
  barValue: { minWidth: 72, textAlign: 'right' },
  week: { flexDirection: 'row', gap: tokens.spacing.xs },
  day: { flex: 1, alignItems: 'center', gap: tokens.spacing.xs },
  cell: { alignSelf: 'stretch', height: 40, borderRadius: tokens.radius.sm, borderWidth: 1 },
});
