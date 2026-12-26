import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { expenseSide, formatMinorDecimal, matchesDay, matchesSearch, type DayFilter, type LedgerEntry, localDay } from '@divitap/core';
import { Amount, useTheme } from '@divitap/ui';
import { ANY_DAY, ExpenseFilterSheet, ExpenseSearchBox, ExpenseTool } from '../ExpenseFinder';
import { t, type AppLocale, useT } from '../../i18n';
import { plainMoney, plainSymbol } from '../../utils/money';
import { useBackToClose } from '../../utils/useBackToClose';
import { Tag } from './parts';
import { GrowingRows } from '../GrowingList';
import { styles } from './styles';

/** An expense, or a payment between two members (kind SETTLEMENT). */
export interface HistoryRow {
  readonly id: string;
  readonly entry: LedgerEntry;
  readonly disputed: boolean;
  readonly atMs: number;
}

/** Kept while an expense is open, so coming back shows the same list. Cleared on leaving the group. */
let keptView: { groupId: string; filter: DayFilter; query: string } | null = null;

/** Call when the group is closed. */
export const forgetExpensesView = () => {
  keptView = null;
};

/** Its own component, so typing in the search box redraws the list and not the whole screen. */
export function GroupExpenses({ groupId, history, activeRecurring, myIds, nameOf, locale, onOpen }: {
  groupId: string;
  history: readonly HistoryRow[];
  activeRecurring: number;
  myIds: ReadonlySet<string>;
  nameOf: (id: string) => string;
  locale: AppLocale;
  onOpen: (rootId: string) => void;
}) {
  const tr = useT();
  const { colors } = useTheme();
  const kept = keptView?.groupId === groupId ? keptView : null;
  const [filter, setFilter] = useState<DayFilter>(kept?.filter ?? ANY_DAY);
  const [query, setQuery] = useState(kept?.query ?? '');
  const [searchOpen, setSearchOpen] = useState(query !== '');
  const [filterOpen, setFilterOpen] = useState(false);
  useEffect(() => {
    keptView = { groupId, filter, query };
  }, [groupId, filter, query]);
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery('');
  }, []);
  useBackToClose(searchOpen, closeSearch);

  const rows = history.map((row) => {
    const e = row.entry;
    const from = e.payers[0]?.participantId ?? e.createdBy;
    const to = e.splits[0]?.participantId ?? '';
    const payment =
      e.kind !== 'SETTLEMENT'
        ? null
        : myIds.has(from)
          ? t(locale, 'settleIPaid').replace('{name}', () => nameOf(to))
          : myIds.has(to)
            ? t(locale, 'settlePaidMe').replace('{name}', () => nameOf(from))
            : t(locale, 'settleRow').replace('{from}', () => nameOf(from)).replace('{to}', () => nameOf(to));
    return { row, e, payment, paidBy: nameOf(from), date: localDay(e.createdAtMs) };
  });
  const expenseCount = rows.filter((r) => r.payment === null).length;
  const shown = rows.filter(
    ({ e, payment, paidBy, date }) =>
      matchesDay(date, filter) &&
      matchesSearch([payment, e.description, e.category, paidBy, date, plainMoney(e.amountMinor, e.currency), formatMinorDecimal(e.amountMinor, e.currency)].join(' '), query)
  );
  const filtered = filter.year !== null || filter.month !== null;
  const narrowed = filtered || query.trim() !== '';

  return (
    <View style={[styles.panel, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]} testID="group-expenses-card">
      <View style={styles.cardHead}>
        <View style={styles.flex}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{tr('uiGroupExpenses')}</Text>
          <Text style={[styles.subtle, { color: colors.textMuted }]} testID="group-expenses-count">
            {narrowed
              ? t(locale, 'expenseShown').replace('{n}', String(shown.length)).replace('{total}', String(rows.length))
              : tr('ui0ActiveRecurring1ExpenseS', activeRecurring, expenseCount)}
          </Text>
        </View>
        {rows.length > 0 ? (
          <>
            <ExpenseTool kind="search" label={t(locale, 'expenseSearch')} on={searchOpen} onPress={() => (searchOpen ? closeSearch() : setSearchOpen(true))} testID="group-expense-search-btn" />
            <ExpenseTool kind="filter" label={t(locale, 'expenseFilter')} on={filtered} onPress={() => setFilterOpen(true)} testID="group-expense-filter-btn" />
          </>
        ) : null}
      </View>
      {searchOpen ? <ExpenseSearchBox value={query} onChange={setQuery} onClose={closeSearch} locale={locale} /> : null}
      {rows.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>{tr('uiNoExpensesInThisGroupYet')}</Text> : null}
      {rows.length > 0 && shown.length === 0 ? (
        <Text style={[styles.empty, { color: colors.textMuted }]} testID="group-expenses-no-match">{t(locale, 'expenseNoMatch')}</Text>
      ) : null}
      <GrowingRows rows={shown}>
        {({ row, e, payment, paidBy, date }, idx) => {
        if (payment !== null) {
          return (
            <Pressable
              key={row.id}
              accessibilityRole="button"
              onPress={() => onOpen(row.id)}
              style={[styles.expenseRow, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              testID={`group-payment-item-${idx}`}
            >
              <View style={styles.flex}>
                <View style={styles.expenseTitleRow}>
                  <Text style={[styles.rowName, styles.shrink, { color: colors.text }]} numberOfLines={1}>{payment}</Text>
                  <Tag label={t(locale, 'settleTag')} />
                </View>
                <Text style={[styles.subtle, { color: colors.textMuted }]} numberOfLines={1}>{date} • {e.description}{row.disputed ? ` • ${tr('uiDisputed')}` : ''}</Text>
              </View>
              <Amount amountMinor={e.amountMinor} currency={e.currency} symbol={plainSymbol(e.currency)} size="body" align="end" color={colors.primaryFill} />
              <ChevronRight color={colors.textMuted} size={16} />
            </Pressable>
          );
        }
        const side = expenseSide(e, myIds);
        return (
          <Pressable
            key={row.id}
            accessibilityRole="button"
            onPress={() => onOpen(row.id)}
            style={[styles.expenseRow, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
            testID={`group-expense-item-${idx}`}
          >
            <View style={styles.flex}>
              <View style={styles.expenseTitleRow}>
                <Text style={[styles.rowName, styles.shrink, { color: colors.text }]} numberOfLines={1}>
                  {e.description}
                </Text>
                {e.category && e.category !== 'General' ? <Tag label={e.category} /> : null}
              </View>
              <Text style={[styles.subtle, { color: colors.textMuted }]} numberOfLines={1}>{tr('uiPaidBy012', paidBy, date, row.disputed ? ` • ${tr('uiDisputed')}` : '')}</Text>
            </View>
            <Amount
              amountMinor={e.amountMinor}
              currency={e.currency} symbol={plainSymbol(e.currency)}
              size="body"
              align="end"
              color={side === 'lent' ? colors.positive : side === 'borrowed' ? colors.negative : colors.primaryFill}
            />
            <ChevronRight color={colors.textMuted} size={16} />
          </Pressable>
        );
        }}
      </GrowingRows>
      <ExpenseFilterSheet
        visible={filterOpen}
        days={rows.map((r) => r.date)}
        filter={filter}
        onChange={setFilter}
        count={shown.length}
        locale={locale}
        onClose={() => setFilterOpen(false)}
      />
    </View>
  );
}
