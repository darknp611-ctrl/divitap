import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ListFilter, Search, X } from 'lucide-react-native';
import { dayChoices, type DayFilter } from '@divitap/core';
import { BottomSheet, Button, Chip, tokens, type, useTheme } from '@divitap/ui';
import { t, type AppLocale } from '../i18n';

export const ANY_DAY: DayFilter = { year: null, month: null, day: null };

export function ExpenseTool({ kind, label, on, onPress, testID }: { kind: 'search' | 'filter'; label: string; on: boolean; onPress: () => void; testID: string }) {
  const { colors } = useTheme();
  const Icon = kind === 'search' ? Search : ListFilter;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      hitSlop={4}
      onPress={onPress}
      style={[styles.tool, { backgroundColor: on ? colors.primaryFill : colors.primarySoft }]}
      testID={testID}
    >
      <Icon color={on ? colors.onPrimary : colors.primary} size={20} />
    </Pressable>
  );
}

export function ExpenseSearchBox({ value, onChange, onClose, locale }: { value: string; onChange: (text: string) => void; onClose: () => void; locale: AppLocale }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
      <Search color={colors.textMuted} size={18} />
      <TextInput
        autoFocus
        value={value}
        onChangeText={onChange}
        placeholder={t(locale, 'expenseSearch')}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={t(locale, 'expenseSearch')}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, { color: colors.text }]}
        testID="group-expense-search-input"
      />
      <Pressable accessibilityRole="button" accessibilityLabel={t(locale, 'expenseSearchClose')} hitSlop={12} onPress={onClose} testID="group-expense-search-close">
        <X color={colors.textMuted} size={18} />
      </Pressable>
    </View>
  );
}

export interface ExpenseFilterSheetProps {
  visible: boolean;
  /** Every expense's day as YYYY-MM-DD. */
  days: readonly string[];
  filter: DayFilter;
  onChange: (filter: DayFilter) => void;
  /** How many expenses are listed with this filter. */
  count: number;
  locale: AppLocale;
  onClose: () => void;
}

export function ExpenseFilterSheet({ visible, days, filter, onChange, count, locale, onClose }: ExpenseFilterSheetProps) {
  const { colors } = useTheme();
  const choices = dayChoices(days, filter);
  const monthName = (month: string) => new Date(Date.UTC(2024, Number(month) - 1, 1)).toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' });

  const row = (name: string, label: string, options: readonly string[], chosen: string | null, pick: (value: string | null) => void, show = (v: string) => v) => (
    <View style={styles.group}>
      <Text style={[type.labelLg, { color: colors.textMuted }]}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label={t(locale, 'expenseFilterAll')} selected={chosen === null} onPress={() => pick(null)} testID={`expense-filter-${name}-all`} />
        {options.map((o) => (
          <Chip key={o} label={show(o)} selected={chosen === o} onPress={() => pick(o)} testID={`expense-filter-${name}-${o}`} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <BottomSheet visible={visible} title={t(locale, 'expenseFilter')} onClose={onClose} hideDone testID="expense-filter-sheet">
      {row('year', t(locale, 'expenseFilterYear'), choices.years, filter.year, (year) => onChange({ year, month: null, day: null }))}
      {row('month', t(locale, 'expenseFilterMonth'), choices.months, filter.month, (month) => onChange({ ...filter, month, day: null }), monthName)}
      {filter.month !== null
        ? row('day', t(locale, 'expenseFilterDay'), choices.days, filter.day, (day) => onChange({ ...filter, day }), (d) => String(Number(d)))
        : null}
      <View style={styles.actions}>
        <Button label={t(locale, 'expenseFilterClear')} variant="secondary" style={styles.flex} onPress={() => onChange(ANY_DAY)} testID="expense-filter-clear" />
        <Button label={t(locale, 'expenseFilterShow').replace('{n}', String(count))} style={styles.flex} onPress={onClose} testID="expense-filter-show" />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tool: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.md,
    minHeight: 44,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: tokens.typography.sizes.body, paddingVertical: tokens.spacing.sm },
  group: { gap: tokens.spacing.xs },
  chips: { gap: tokens.spacing.sm },
  actions: { flexDirection: 'row', gap: tokens.spacing.sm },
});
