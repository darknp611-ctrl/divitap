import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { ArrowLeft, Check, ChevronRight, LogIn, Pencil, Plus, Search, Share2 } from 'lucide-react-native';
import {
  activeSettlements,
  computeConvertedNetBalances,
  csvFileName,
  expenseSide,
  formatMinorDecimal,
  groupExpensesCsv,
  groupReport,
  listUnconvertedCurrencies,
  matchesDay,
  matchesSearch,
  openTotals,
  pairwiseOpenDebts,
  resolveEffectiveExpenses,
  resolveRoot,
  simplifyDebts,
  splitEqual,
  type DayFilter,
  type LedgerEntry,
  type OpenDebt,
} from '@divitap/core';
import {
  Amount,
  Avatar,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  Input,
  PillAction,
  SlideToSettle,
  Snackbar,
  Toggle,
  tokens,
  useTheme,
} from '@divitap/ui';
import { BalanceLinkCard } from '../components/BalanceLinkCard';
import { ANY_DAY, ExpenseFilterSheet, ExpenseSearchBox, ExpenseTool } from '../components/ExpenseFinder';
import { GroupCharts, GroupChartsLocked } from '../components/charts/GroupCharts';
import { GroupBadge } from '../components/GroupBadge';
import { GroupEditSheet } from '../components/GroupEditSheet';
import { HeroCard } from '../components/HeroCard';
import { InviteCard, JoinCard } from '../components/GroupInvites';
import { createUuidV4, parseMajorToMinor } from '../utils/formatting';
import type { GroupMode, LocalGroup } from '../data/localDb';
import type { GroupChange } from '../data/repository';
import { t, type AppLocale } from '../i18n';
import { confirmDestructive } from '../utils/confirm';
import { PageTitle } from '../components/PageTitle';
import { SettleConfirm } from '../components/SettleConfirm';
import { reportError } from '../observability';
import { plainMoney, plainSymbol } from '../utils/money';
import { reportTheme } from '../utils/reportTheme';
import { shareCsv } from '../utils/shareCsv';
import { reportWords, shareReport } from '../utils/shareReport';
import { useBackToClose } from '../utils/useBackToClose';
import type { AppDataSnapshot, Route } from '../types/navigation';

export interface GroupsScreenProps {
  data: AppDataSnapshot;
  selectedGroupId: string | null;
  onSelectGroup: (groupId: string | null) => void;
  onCreateGroup: (
    name: string,
    extraMemberNames: string[],
    groupMode: GroupMode,
    tripCurrency: string | null
  ) => Promise<void>;
  onUpdateGroupMode: (
    groupId: string,
    groupMode: GroupMode,
    tripCurrency: string | null
  ) => Promise<void>;
  onAddMember: (groupId: string, displayName: string) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onArchiveGroup: (groupId: string) => Promise<void>;
  onUnarchiveGroup: (groupId: string) => Promise<void>;
  onCreateBalanceLink: (params: {
    groupId: string;
    title: string;
    currency: string;
    summary: ReadonlyArray<{ fromName: string; toName: string; amountMinor: number }>;
  }) => Promise<string>;
  onEditGroup: (group: LocalGroup, change: GroupChange) => Promise<void>;
  /** Saves all of them or none. */
  onSettle: (entries: LedgerEntry[]) => Promise<void>;
  onToggleRecurringRule: (id: string, active: boolean) => Promise<void>;
  onRunDueRecurring: () => Promise<number>;
  /** Saves a quick equal-split expense made from the group list. */
  onQuickAddExpense: (entry: LedgerEntry) => Promise<void>;
  onNavigate: (route: Route) => void;
  /** Code from a divitap://join/<code> link; joining still needs the user's tap. */
  joinCode?: string | null;
  /** The join sheet was closed, so that link is done with. */
  onJoinClosed: () => void;
  /** Free plan: Charts shows what Premium adds instead. */
  chartsLocked: boolean;
  onJoined: () => Promise<void>;
}

const GROUP_MODES: ReadonlyArray<{ readonly id: GroupMode; readonly key: 'groupModeStandard' | 'groupModeHousehold' | 'groupModeTrip' }> = [
  { id: 'standard', key: 'groupModeStandard' },
  { id: 'household', key: 'groupModeHousehold' },
  { id: 'trip', key: 'groupModeTrip' },
];

function groupModeLabel(locale: AppLocale, mode: GroupMode): string {
  if (mode === 'household') return t(locale, 'groupModeHousehold');
  if (mode === 'trip') return t(locale, 'groupModeTrip');
  return t(locale, 'groupModeStandard');
}

type DetailTab = 'expenses' | 'balances' | 'charts' | 'members' | 'settings';
const DETAIL_TABS: ReadonlyArray<{ id: DetailTab; label: string }> = [
  { id: 'expenses', label: 'Expenses' },
  { id: 'balances', label: 'Balances' },
  { id: 'charts', label: 'Charts' },
  { id: 'members', label: 'Members' },
  { id: 'settings', label: 'Settings' },
];

/** Selectable pill (the shared Chip is 48 tall; these mockups use slimmer ones). */
function Pill({
  label,
  selected,
  onPress,
  testID,
  grow,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  grow?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      testID={testID}
      style={[
        styles.pill,
        grow && styles.pillGrow,
        selected
          ? { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill }
          : { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.pillText, { color: selected ? colors.onPrimary : colors.text }]} numberOfLines={1} adjustsFontSizeToFit={grow} minimumFontScale={0.75}>
        {label}
      </Text>
    </Pressable>
  );
}

/** An expense, or a payment between two members (kind SETTLEMENT). */
interface HistoryRow {
  readonly id: string;
  readonly entry: LedgerEntry;
  readonly disputed: boolean;
  readonly atMs: number;
}

/** Kept while an expense is open, so coming back shows the same list. Cleared on leaving the group. */
let keptView: { groupId: string; filter: DayFilter; query: string } | null = null;

/** Its own component, so typing in the search box redraws the list and not the whole screen. */
function GroupExpenses({ groupId, history, activeRecurring, myIds, nameOf, locale, onOpen }: {
  groupId: string;
  history: readonly HistoryRow[];
  activeRecurring: number;
  myIds: ReadonlySet<string>;
  nameOf: (id: string) => string;
  locale: AppLocale;
  onOpen: (rootId: string) => void;
}) {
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
    return { row, e, payment, paidBy: nameOf(from), date: new Date(e.createdAtMs).toISOString().slice(0, 10) };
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
          <Text style={[styles.cardTitle, { color: colors.text }]}>Group Expenses</Text>
          <Text style={[styles.subtle, { color: colors.textMuted }]} testID="group-expenses-count">
            {narrowed
              ? t(locale, 'expenseShown').replace('{n}', String(shown.length)).replace('{total}', String(rows.length))
              : `${activeRecurring} active recurring • ${expenseCount} expense(s)`}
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
      {rows.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>No expenses in this group yet.</Text> : null}
      {rows.length > 0 && shown.length === 0 ? (
        <Text style={[styles.empty, { color: colors.textMuted }]} testID="group-expenses-no-match">{t(locale, 'expenseNoMatch')}</Text>
      ) : null}
      {shown.map(({ row, e, payment, paidBy, date }, idx) => {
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
                <Text style={[styles.subtle, { color: colors.textMuted }]} numberOfLines={1}>{date} • {e.description}{row.disputed ? ' • Disputed' : ''}</Text>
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
              <Text style={[styles.subtle, { color: colors.textMuted }]} numberOfLines={1}>
                Paid by {paidBy} • {date}
                {row.disputed ? ' • Disputed' : ''}
              </Text>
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
      })}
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

function Tag({ label, testID }: { label: string; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: colors.primarySoft, borderColor: colors.primaryFill }]} testID={testID}>
      <Text style={[styles.tagText, { color: colors.primaryFill }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function GroupsScreen({
  data,
  selectedGroupId,
  onSelectGroup,
  onCreateGroup,
  onUpdateGroupMode,
  onAddMember,
  onRemoveMember,
  onArchiveGroup,
  onUnarchiveGroup,
  onCreateBalanceLink,
  onEditGroup,
  onSettle,
  onToggleRecurringRule,
  onRunDueRecurring,
  onQuickAddExpense,
  onNavigate,
  joinCode,
  onJoinClosed,
  chartsLocked,
  onJoined,
}: GroupsScreenProps) {
  const { colors } = useTheme();
  const compact = useWindowDimensions().width < 400;
  const [groupName, setGroupName] = useState('');
  const [initialMembers, setInitialMembers] = useState('');
  const [newGroupMode, setNewGroupMode] = useState<GroupMode>('standard');
  const [newTripCurrency, setNewTripCurrency] = useState(data.homeCurrency);
  const [detailTripCurrency, setDetailTripCurrency] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [settling, setSettling] = useState<{ readonly name: string; readonly debts: readonly OpenDebt[] } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(Boolean(joinCode));
  const [inviteOpen, setInviteOpen] = useState(false);
  const [tab, setTab] = useState<DetailTab>('expenses');
  const [quickGroupId, setQuickGroupId] = useState<string | null>(null);
  const [quickDesc, setQuickDesc] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);

  useEffect(() => {
    if (joinCode) setJoinOpen(true);
  }, [joinCode]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3_000);
    return () => clearTimeout(id);
  }, [toast]);

  // Also reached with Android's back gesture, so the next group never opens on the last one's tab or sheet.
  useEffect(() => {
    if (selectedGroupId) return;
    keptView = null;
    setTab('expenses');
    setEditOpen(false);
    setInviteOpen(false);
    setSettling(null);
  }, [selectedGroupId]);

  const closeJoin = () => {
    setJoinOpen(false);
    onJoinClosed();
  };
  const signedIn = Boolean(data.authEmail) && data.identityState !== 'other-account';
  const selectedGroup = data.groups.find((g) => g.id === selectedGroupId) ?? null;
  const groupCurrency = (g: { groupMode: GroupMode; tripCurrency?: string | null }) =>
    g.groupMode === 'trip' && g.tripCurrency ? g.tripCurrency : data.homeCurrency;
  const modeSubtitle = (g: { groupMode: GroupMode; tripCurrency?: string | null; archivedAt?: number | null }) =>
    `${groupModeLabel(data.locale, g.groupMode)}${g.groupMode === 'trip' && g.tripCurrency ? ` (${plainSymbol(g.tripCurrency)})` : ''}${
      g.archivedAt ? ' • Archived' : ''
    }`;

  const handleCreate = async () => {
    if (!groupName.trim()) return;
    setBusy(true);
    try {
      const extras = initialMembers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const cleanTripCur =
        newGroupMode === 'trip' ? newTripCurrency.trim().toUpperCase() || data.homeCurrency : null;
      await onCreateGroup(groupName.trim(), extras, newGroupMode, cleanTripCur);
      setGroupName('');
      setInitialMembers('');
      setNewGroupMode('standard');
      setNewTripCurrency(data.homeCurrency);
      setCreateOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async () => {
    if (!selectedGroup || !newMemberName.trim()) return;
    setBusy(true);
    try {
      await onAddMember(selectedGroup.id, newMemberName.trim());
      setNewMemberName('');
    } finally {
      setBusy(false);
    }
  };

  const memberIdsOf = (groupId: string): string[] => {
    const ids = [data.currentUserId];
    for (const m of data.groupMembers.filter((gm) => gm.groupId === groupId)) {
      const pid = m.userId ?? m.id;
      if (!ids.includes(pid)) ids.push(pid);
    }
    return ids;
  };

  const quickGroup = data.groups.find((g) => g.id === quickGroupId) ?? null;
  const closeQuick = () => {
    setQuickGroupId(null);
    setQuickDesc('');
    setQuickAmount('');
    setQuickError(null);
  };
  const handleQuickSave = async () => {
    if (!quickGroup) return;
    const cur = groupCurrency(quickGroup);
    const total = parseMajorToMinor(quickAmount, cur, data.locale);
    if (!quickDesc.trim()) {
      setQuickError('Enter a description.');
      return;
    }
    if (total === null || total <= 0) {
      setQuickError('Enter a positive amount.');
      return;
    }
    setBusy(true);
    try {
      const ids = memberIdsOf(quickGroup.id);
      await onQuickAddExpense({
        id: createUuidV4(),
        idempotencyKey: createUuidV4(),
        kind: 'EXPENSE',
        targetEntryId: null,
        groupId: quickGroup.id,
        friendLinkId: null,
        createdBy: data.currentUserId,
        amountMinor: total,
        currency: cur,
        exchangeRateMicros: 1_000_000,
        // The rate is not asked here; without a base a foreign amount shows as "not converted", never as 1:1.
        baseCurrency: cur === data.homeCurrency ? cur : null,
        splitType: 'equal',
        payers: [{ participantId: data.currentUserId, paidMinor: total }],
        splits: splitEqual(total, ids),
        description: quickDesc.trim(),
        category: 'General',
        version: 1,
        createdAtMs: Date.now(),
      });
      closeQuick();
    } finally {
      setBusy(false);
    }
  };

  const listSheets = (
    <>
      <BottomSheet visible={createOpen} title="New Shared Group" onClose={() => setCreateOpen(false)} hideDone testID="create-group-card">
        <Text style={[styles.subtle, { color: colors.textMuted }]}>Split bills for trips, households, or events</Text>
        <Input label="Group Name" value={groupName} onChangeText={setGroupName} placeholder="e.g. Montreal Trip" testID="group-name-input" />
        <Input
          label="Initial Members (comma-separated)"
          value={initialMembers}
          onChangeText={setInitialMembers}
          placeholder="e.g. Sam, Maya"
          testID="group-members-input"
        />
        {data.friends.length > 0 ? (
          <View style={styles.quickRow}>
            <Text style={[styles.subtle, { color: colors.textMuted }]}>Quick add:</Text>
            {data.friends.slice(0, 6).map((f, idx) => (
              <Pressable
                key={f.id}
                accessibilityRole="button"
                onPress={() => {
                  const names = initialMembers
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean);
                  if (!names.includes(f.displayName)) setInitialMembers([...names, f.displayName].join(', '));
                }}
                style={[styles.miniTag, { borderColor: colors.primaryFill, backgroundColor: colors.primarySoft }]}
                testID={`create-group-quick-${idx}`}
              >
                <Text style={[styles.miniTagText, { color: colors.primaryFill }]}>+ {f.displayName}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Text style={[styles.fieldLabel, { color: colors.text }]}>{t(data.locale, 'groupModeTitle')}</Text>
        <View style={styles.pillRow}>
          {GROUP_MODES.map((m) => (
            <Pill
              key={m.id}
              grow
              label={t(data.locale, m.key)}
              selected={newGroupMode === m.id}
              testID={`create-group-mode-${m.id}`}
              onPress={() => setNewGroupMode(m.id)}
            />
          ))}
        </View>
        {newGroupMode === 'trip' ? (
          <Input
            label="Trip Currency (ISO)"
            value={newTripCurrency}
            onChangeText={setNewTripCurrency}
            placeholder="EUR"
            testID="create-group-trip-currency-input"
          />
        ) : null}
        <View style={styles.sheetActions}>
          <Button label="Cancel" variant="destructive" onPress={() => setCreateOpen(false)} testID="create-group-cancel-btn" />
          <Button
            label="Create Group"
            style={styles.flex}
            disabled={busy || !groupName.trim()}
            testID="create-group-btn"
            onPress={() => void handleCreate()}
          />
        </View>
      </BottomSheet>

      <BottomSheet visible={joinOpen} title="Join a Group" onClose={closeJoin} hideDone testID="join-group-sheet">
        <View style={styles.sheetSubRow}>
          <Text style={[styles.subtle, styles.flex, { color: colors.textMuted }]}>
            Enter a 16-character invite code shared with you
          </Text>
          <Tag label="Invite" />
        </View>
        <JoinCard
          locale={data.locale}
          signedIn={signedIn}
          initialCode={joinCode}
          section="code"
          onCancel={closeJoin}
          onJoined={onJoined}
        />
      </BottomSheet>

      <BottomSheet visible={quickGroup !== null} title="Add Group Expense" onClose={closeQuick} hideDone testID="quick-group-expense-sheet">
        {quickGroup ? (
          <>
            <Text style={[styles.subtle, { color: colors.textMuted }]}>
              Split equally across {memberIdsOf(quickGroup.id).length} members in {quickGroup.name}
            </Text>
            <Input label="Description" value={quickDesc} onChangeText={setQuickDesc} placeholder="e.g. Internet Bill" testID="quick-expense-desc-input" />
            <Input
              label={`Total Amount (${plainSymbol(groupCurrency(quickGroup))})`}
              value={quickAmount}
              onChangeText={setQuickAmount}
              placeholder="60.00"
              keyboardType="decimal-pad"
              testID="quick-expense-amount-input"
            />
            {quickError ? <Text style={[styles.subtle, { color: colors.negative }]}>{quickError}</Text> : null}
            <View style={styles.sheetActions}>
              <Button label="Cancel" variant="destructive" onPress={closeQuick} testID="quick-expense-cancel-btn" />
              <Button
                label="Save Expense"
                style={styles.flex}
                disabled={busy}
                testID="quick-expense-save-btn"
                onPress={() => void handleQuickSave()}
              />
            </View>
          </>
        ) : null}
      </BottomSheet>
    </>
  );

  if (selectedGroup) {
    const members = data.groupMembers.filter((m) => m.groupId === selectedGroup.id);
    const nameMap = new Map<string, string>();
    const former = data.formerMembers.filter((m) => m.groupId === selectedGroup.id);
    for (const m of [...former, ...members]) nameMap.set(m.userId ?? m.id, m.displayName);
    nameMap.set(data.currentUserId, data.currentUserName);
    const nameOf = (id: string) =>
      id === data.currentUserId ? 'You' : nameMap.get(id) ?? t(data.locale, 'unknownMember');

    const groupEntries = data.ledgerEntries.filter((e) => e.groupId === selectedGroup.id);
    const displayCurrency = groupCurrency(selectedGroup);
    const balances = computeConvertedNetBalances(groupEntries, displayCurrency, data.ledgerEntries);
    const unconverted = listUnconvertedCurrencies(groupEntries, displayCurrency, data.ledgerEntries);
    const myBalance = balances[data.currentUserId] ?? 0;
    const groupRecurring = data.recurringRules.filter((r) => r.groupId === selectedGroup.id);
    let transfers: ReturnType<typeof simplifyDebts> = [];
    try {
      transfers = simplifyDebts(balances);
    } catch {
      transfers = [];
    }
    // What is open between you and each other member. Someone who left is listed only while something is open.
    const myIds = new Set([data.currentUserId, ...[...members, ...former].filter((m) => m.userId === data.currentUserId).map((m) => m.id)]);
    const people = new Map<string, { name: string; left: boolean; ids: Set<string> }>();
    for (const m of [...members, ...former]) {
      const key = m.userId ?? m.id;
      if (myIds.has(key)) continue;
      const known = people.get(key);
      if (known) known.ids.add(m.id);
      else people.set(key, { name: m.displayName, left: m.leftAtMs !== null, ids: new Set([key, m.id]) });
    }
    const pairs = [...people]
      .map(([key, p]) => ({ key, ...p, debts: pairwiseOpenDebts(groupEntries, myIds, p.ids) }))
      .filter((p) => !p.left || p.debts.length > 0);

    const exportCsv = async () => {
      const csv = groupExpensesCsv(groupEntries, members.map((m) => m.userId ?? m.id), (id) => nameMap.get(id) ?? t(data.locale, 'unknownMember'));
      if (csv === null) {
        setToast(t(data.locale, 'csvNothing'));
        return;
      }
      setBusy(true);
      try {
        await shareCsv(csvFileName(selectedGroup.name, new Date()), csv);
      } catch (err) {
        reportError(err, 'export-group-csv');
        setToast(t(data.locale, 'csvFailed'));
      } finally {
        setBusy(false);
      }
    };
    const exportReport = async () => {
      const doc = groupReport({
        ...reportWords(data.locale),
        theme: reportTheme,
        title: selectedGroup.name,
        currency: displayCurrency,
        money: (minor, currency) => `${minor < 0 ? '-' : ''}${plainMoney(minor, currency)}`,
        entries: groupEntries,
        nameOf: (id) => nameMap.get(id) ?? t(data.locale, 'unknownMember'),
      });
      if (doc === null) {
        setToast(t(data.locale, 'csvNothing'));
        return;
      }
      setBusy(true);
      try {
        await shareReport(csvFileName(selectedGroup.name, new Date()).replace(/\.csv$/, '.pdf'), doc);
      } catch (err) {
        reportError(err, 'export-group-report');
        setToast(t(data.locale, 'repFailed'));
      } finally {
        setBusy(false);
      }
    };
    const resolvedExpenses = resolveEffectiveExpenses(groupEntries)
      .filter((r) => !r.isDeleted)
      .reverse();
    const madeAt = new Map(groupEntries.map((e) => [e.id, e.createdAtMs]));
    const history: HistoryRow[] = [
      ...resolvedExpenses.map((r) => ({ id: r.rootId, entry: r.effectiveEntry, disputed: r.isDisputed, atMs: madeAt.get(r.rootId) ?? r.effectiveEntry.createdAtMs })),
      ...activeSettlements(groupEntries).map((e) => ({ id: e.id, entry: e, disputed: resolveRoot(groupEntries, e.id)?.isDisputed ?? false, atMs: e.createdAtMs })),
    ].sort((a, b) => b.atMs - a.atMs);
    // Expenses in other currencies are shown in the list, not added up as if they were this one.
    const totalGroupSpendMinor = resolvedExpenses
      .filter((r) => r.effectiveEntry.currency === displayCurrency)
      .reduce((acc, r) => acc + r.effectiveEntry.amountMinor, 0);
    const activeRecurring = groupRecurring.filter((r) => r.active).length;
    const sectionCard = [styles.panel, { backgroundColor: colors.surfaceLow, borderColor: colors.border }];

    return (
      <View style={styles.root} testID="group-detail-screen">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.detailHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => onSelectGroup(null)}
              style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              testID="group-detail-back-btn"
            >
              <ArrowLeft color={colors.primaryFill} size={20} />
            </Pressable>
            <GroupBadge group={selectedGroup} photo={data.groupPhotos[selectedGroup.id]} />
            <View style={styles.flex}>
              <View style={styles.nameRow}>
                <Text style={[styles.detailName, styles.shrink, { color: colors.text }]} numberOfLines={2}>
                  {selectedGroup.name}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(data.locale, 'groupEditBtn')}
                  onPress={() => setEditOpen(true)}
                  hitSlop={10}
                  style={styles.pen}
                  testID="group-edit-btn"
                >
                  <Pencil color={colors.primary} size={16} />
                </Pressable>
              </View>
              <Text style={[styles.subtle, { color: colors.textMuted }]} numberOfLines={1}>
                {members.length} member{members.length === 1 ? '' : 's'} • {modeSubtitle(selectedGroup)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setInviteOpen(true)}
              style={[styles.outlinePill, { backgroundColor: colors.surface, borderColor: colors.border }]}
              testID="group-share-btn"
            >
              <Share2 color={colors.primaryFill} size={16} />
              <Text style={[styles.outlinePillText, { color: colors.primaryFill }]}>Share</Text>
            </Pressable>
          </View>

          <HeroCard style={styles.hero} testID="group-balance-card">
            <View style={styles.heroTop}>
              <View style={styles.flex}>
                <Text style={[styles.heroLabel, { color: colors.onHero }]}>Your Group Balance</Text>
                <Amount
                  amountMinor={Math.abs(myBalance)}
                  currency={displayCurrency} symbol={plainSymbol(displayCurrency)}
                  size="display"
                  align="start"
                  color={colors.onHero}
                  testID="group-balance-amount"
                />
                <Text style={[styles.heroStatus, { color: colors.onHero }]}>
                  {myBalance === 0
                    ? `All settled up in ${plainSymbol(displayCurrency)}`
                    : myBalance > 0
                      ? 'You are owed in this group'
                      : 'You owe in this group'}
                </Text>
                {unconverted.length > 0 ? (
                  <Text style={[styles.heroStatus, { color: colors.onHero }]} testID="group-not-converted">
                    {t(data.locale, 'balanceNotConverted').replace('{currencies}', unconverted.join(', '))}
                  </Text>
                ) : null}
              </View>
              <View style={[styles.spendChip, { backgroundColor: colors.background }]}>
                <Text style={[styles.spendLabel, { color: colors.textMuted }]}>Total Group Spend ({plainSymbol(displayCurrency)})</Text>
                <Text style={[styles.spendValue, { color: colors.text }]}>
                  {plainMoney(totalGroupSpendMinor, displayCurrency)}
                </Text>
              </View>
            </View>
            <View style={styles.heroActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => onNavigate({ name: 'addExpense', defaultGroupId: selectedGroup.id })}
                style={[styles.heroBtn, { backgroundColor: colors.text }]}
                testID="group-add-expense-btn"
              >
                <Plus color={colors.background} size={18} />
                <Text style={[styles.heroBtnText, { color: colors.background }]}>Add Expense</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => onNavigate({ name: 'settleUp', groupId: selectedGroup.id, currency: displayCurrency })}
                style={[styles.heroBtn, { backgroundColor: colors.background }]}
                testID="group-settle-up-btn"
              >
                <Check color={colors.text} size={18} />
                <Text style={[styles.heroBtnText, { color: colors.text }]}>Settle Up</Text>
              </Pressable>
            </View>
          </HeroCard>

          <View style={[styles.segment, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {DETAIL_TABS.map(({ id, label }) => {
              const active = tab === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setTab(id)}
                  style={[styles.segmentItem, active && { backgroundColor: colors.primaryFill }]}
                  testID={`group-tab-${id}`}
                >
                  <Text style={[styles.segmentText, { color: active ? colors.onPrimary : colors.textMuted }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {tab === 'expenses' ? (
            <GroupExpenses
              groupId={selectedGroup.id}
              history={history}
              activeRecurring={activeRecurring}
              myIds={myIds}
              nameOf={nameOf}
              locale={data.locale}
              onOpen={(rootEntryId) => onNavigate({ name: 'expenseDetail', rootEntryId })}
            />
          ) : null}

          {tab === 'charts' ? (
            chartsLocked ? (
              <GroupChartsLocked locale={data.locale} onUpgrade={() => onNavigate({ name: 'paywall', reason: 'chartView' })} />
            ) : (
              <GroupCharts expenses={resolvedExpenses.map((r) => r.effectiveEntry)} currency={displayCurrency} nameOf={nameOf} locale={data.locale} />
            )
          ) : null}

          {tab === 'balances' ? (
            <View style={sectionCard} testID="group-balances-card">
              <Text style={[styles.cardTitle, { color: colors.text }]}>{t(data.locale, 'groupBalancesTitle')}</Text>
              <Text style={[styles.subtle, { color: colors.textMuted }]}>{t(data.locale, 'groupBalancesHint')}</Text>
              {pairs.map((p, idx) => {
                const totals = openTotals(p.debts);
                return (
                  <SlideToSettle
                    key={p.key}
                    label={t(data.locale, 'settleSlideLabel')}
                    disabled={totals.length === 0}
                    onSlide={() => setSettling({ name: p.name, debts: p.debts })}
                    radius={tokens.radius.md}
                    testID={`group-balance-slide-${idx}`}
                  >
                    {(a11y) => (
                      <View
                        {...a11y}
                        accessible
                        style={[styles.expenseRow, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                        testID={`group-balance-row-${idx}`}
                      >
                        <View style={styles.flex}>
                          <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                            {p.name}
                          </Text>
                          {totals.length === 0 ? <Text style={[styles.subtle, { color: colors.textMuted }]}>settled</Text> : null}
                        </View>
                        <View style={styles.rowAmount}>
                          {(totals.length > 0 ? totals : [{ currency: displayCurrency, theyOweMinor: 0 }]).map((x) => (
                            <Amount
                              key={x.currency}
                              amountMinor={Math.abs(x.theyOweMinor)}
                              currency={x.currency} symbol={plainSymbol(x.currency)}
                              direction={x.theyOweMinor > 0 ? 'owed' : x.theyOweMinor < 0 ? 'owe' : 'neutral'}
                              size="body"
                              align="end"
                            />
                          ))}
                        </View>
                      </View>
                    )}
                  </SlideToSettle>
                );
              })}
              {pairs.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>{`All settled up in ${plainSymbol(displayCurrency)}.`}</Text> : null}
            </View>
          ) : null}

          {tab === 'members' ? (
            <View style={sectionCard} testID="group-members-card">
              <View style={styles.cardHead}>
                <Text style={[styles.cardTitle, styles.flex, { color: colors.text }]}>Group Members</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setInviteOpen(true)}
                  style={[styles.miniTag, styles.inviteBtn, { borderColor: colors.primaryFill, backgroundColor: colors.primarySoft }]}
                  testID="group-invite-open-btn"
                >
                  <Text style={[styles.miniTagText, { color: colors.primaryFill }]}>Invite Link</Text>
                </Pressable>
              </View>
              {members.map((m, idx) => {
                const key = m.userId ?? m.id;
                const bal = balances[key] ?? 0;
                const isMe = key === data.currentUserId;
                return (
                  <View
                    key={m.id}
                    style={[styles.memberRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
                    testID={`group-member-item-${idx}`}
                  >
                    <Avatar name={m.displayName} picture={m.userId ? data.pictures[m.userId] : null} />
                    <View style={styles.flex}>
                      <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                        {isMe ? 'You' : m.displayName}
                      </Text>
                      <Text style={[styles.subtle, { color: colors.textMuted }]}>
                        {m.userId ? 'Member' : 'Placeholder member'}
                      </Text>
                    </View>
                    <View style={styles.rowAmount}>
                      <Amount
                        amountMinor={Math.abs(bal)}
                        currency={displayCurrency} symbol={plainSymbol(displayCurrency)}
                        direction={bal > 0 ? 'owed' : bal < 0 ? 'owe' : 'neutral'}
                        size="body"
                        align="end"
                      />
                      <Text style={[styles.subtle, { color: colors.textMuted }]}>
                        {bal === 0 ? 'settled' : bal > 0 ? 'gets back' : 'owes'}
                      </Text>
                    </View>
                    {m.role !== 'owner' ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${m.displayName}`}
                        onPress={() =>
                          confirmDestructive(
                            data.locale,
                            `Remove ${m.displayName}?`,
                            'They leave this group and stop seeing it. Past expenses stay.',
                            'Remove',
                            () => void onRemoveMember(m.id)
                          )
                        }
                        hitSlop={9}
                        style={[styles.removeBtn, { borderColor: colors.negative }]}
                        testID={`group-remove-member-${idx}`}
                      >
                        <Text style={[styles.removeText, { color: colors.negative }]}>Remove</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
              <View style={[styles.addMemberRow, { borderTopColor: colors.border }]}>
                <TextInput
                  value={newMemberName}
                  onChangeText={setNewMemberName}
                  placeholder="Add member name (e.g. Alex)"
                  placeholderTextColor={colors.textMuted}
                  accessibilityLabel="Add member name"
                  style={[styles.inlineInput, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                  testID="group-add-member-input"
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || !newMemberName.trim()}
                  onPress={() => void handleAddMember()}
                  style={[
                    styles.addSmall,
                    {
                      backgroundColor: newMemberName.trim() ? colors.primaryFill : colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                  testID="group-add-member-btn"
                >
                  <Text style={[styles.pillText, { color: newMemberName.trim() ? colors.onPrimary : colors.textMuted }]}>
                    Add
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {tab === 'settings' ? (
            <>
              <View style={sectionCard} testID="group-mode-card">
                <Text style={[styles.cardTitle, { color: colors.text }]}>{t(data.locale, 'groupModeTitle')}</Text>
                <Text style={[styles.subtle, { color: colors.textMuted }]}>{modeSubtitle(selectedGroup)}</Text>
                <View style={styles.pillRow}>
                  {GROUP_MODES.map((m) => (
                    <Pill
                      key={m.id}
                      grow
                      label={t(data.locale, m.key)}
                      selected={selectedGroup.groupMode === m.id}
                      testID={`group-mode-${m.id}`}
                      onPress={() => {
                        const nextCur =
                          m.id === 'trip'
                            ? detailTripCurrency.trim().toUpperCase() || selectedGroup.tripCurrency || data.homeCurrency
                            : null;
                        void onUpdateGroupMode(selectedGroup.id, m.id, nextCur);
                      }}
                    />
                  ))}
                </View>
                {selectedGroup.groupMode === 'trip' ? (
                  <View style={styles.inlineForm}>
                    <Input
                      label="Trip Currency (ISO)"
                      value={detailTripCurrency || selectedGroup.tripCurrency || data.homeCurrency}
                      onChangeText={setDetailTripCurrency}
                      placeholder="EUR"
                      testID="group-trip-currency-input"
                    />
                    <Button
                      label="Apply Trip Currency"
                      variant="secondary"
                      testID="group-trip-currency-apply-btn"
                      onPress={() => {
                        const clean =
                          detailTripCurrency.trim().toUpperCase() || selectedGroup.tripCurrency || data.homeCurrency;
                        void onUpdateGroupMode(selectedGroup.id, 'trip', clean);
                      }}
                    />
                    <View style={styles.summaryRow} testID="group-trip-summary">
                      <Text style={[styles.subtle, styles.flex, { color: colors.textMuted }]}>
                        Trip Spend Summary ({plainSymbol(displayCurrency)}) • {resolvedExpenses.length} expense(s)
                      </Text>
                      <Amount amountMinor={totalGroupSpendMinor} currency={displayCurrency} symbol={plainSymbol(displayCurrency)} size="body" />
                    </View>
                  </View>
                ) : null}
                {selectedGroup.groupMode === 'household' ? (
                  <View style={[styles.summaryRow, styles.inlineForm]} testID="group-household-summary">
                    <Text style={[styles.subtle, styles.flex, { color: colors.textMuted }]}>
                      Household Utilities & Recurring • {activeRecurring} active recurring • {resolvedExpenses.length}{' '}
                      expense(s)
                    </Text>
                    <Amount amountMinor={totalGroupSpendMinor} currency={displayCurrency} symbol={plainSymbol(displayCurrency)} size="body" />
                  </View>
                ) : null}
              </View>

              <View style={sectionCard} testID="group-balance-links-card">
                <View style={styles.cardHead}>
                  <Text style={[styles.cardTitle, styles.flex, { color: colors.text }]}>
                    {t(data.locale, 'balanceLinksTitle')}
                  </Text>
                  <Tag label="Public View" />
                </View>
                <BalanceLinkCard
                  key={selectedGroup.id}
                  locale={data.locale}
                  signedIn={signedIn}
                  isDebugBuild={data.isDebugBuild}
                  onOpen={() =>
                    onCreateBalanceLink({
                      groupId: selectedGroup.id,
                      title: selectedGroup.name,
                      currency: displayCurrency,
                      summary: transfers.map((tr) => ({
                        fromName: nameMap.get(tr.from) ?? t(data.locale, 'unknownMember'),
                        toName: nameMap.get(tr.to) ?? t(data.locale, 'unknownMember'),
                        amountMinor: tr.amountMinor,
                      })),
                    })
                  }
                />
              </View>

              <View style={sectionCard} testID="group-recurring-card">
                <Text style={[styles.cardTitle, { color: colors.text }]}>{t(data.locale, 'recurringRulesTitle')}</Text>
                {groupRecurring.length === 0 ? (
                  <Text style={[styles.subtle, { color: colors.textMuted }]}>No recurring rules for this group yet.</Text>
                ) : (
                  groupRecurring.map((rule, idx) => (
                    <View key={rule.id} testID={`group-recurring-item-${idx}`}>
                      <Toggle
                        label={`${rule.description} (${rule.frequency})`}
                        description={plainMoney(rule.amountMinor, rule.currency)}
                        value={rule.active}
                        testID={`group-recurring-toggle-${idx}`}
                        onValueChange={(next) => void onToggleRecurringRule(rule.id, next)}
                      />
                    </View>
                  ))
                )}
                <Button
                  label={t(data.locale, 'runDueRecurringBtn')}
                  variant="secondary"
                  disabled={busy}
                  testID="group-run-recurring-btn"
                  onPress={() => void onRunDueRecurring()}
                />
              </View>

              <View style={sectionCard} testID="group-csv-export-card">
                <Text style={[styles.cardTitle, { color: colors.text }]}>{t(data.locale, 'repTitle')}</Text>
                <Text style={[styles.subtle, { color: colors.textMuted }]}>{t(data.locale, 'repHintGroup')}</Text>
                <Button
                  label={t(data.locale, chartsLocked ? 'repPdfLocked' : 'repPdf')}
                  disabled={busy}
                  testID="group-report-btn"
                  onPress={() => (chartsLocked ? onNavigate({ name: 'paywall', reason: 'chartView' }) : void exportReport())}
                />
                <Text style={[styles.subtle, { color: colors.textMuted }]}>{t(data.locale, 'csvExportHint')}</Text>
                <Button label={t(data.locale, 'repCsv')} variant="secondary" disabled={busy} testID="csv-export-btn" onPress={() => void exportCsv()} />
              </View>

              {!selectedGroup.archivedAt ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    confirmDestructive(
                      data.locale,
                      `Archive ${selectedGroup.name}?`,
                      'It is archived for everyone in the group. Expenses and balances are kept.',
                      'Archive',
                      () => {
                        void onArchiveGroup(selectedGroup.id);
                        onSelectGroup(null);
                      }
                    )
                  }
                  style={[styles.archiveBtn, { borderColor: colors.negative }]}
                  testID="archive-group-btn"
                >
                  <Text style={[styles.archiveText, { color: colors.negative }]}>Archive Group</Text>
                </Pressable>
              ) : selectedGroup.gone ? null : (
                <Button
                  label={t(data.locale, 'groupUnarchive')}
                  disabled={busy}
                  testID="unarchive-group-btn"
                  onPress={() =>
                    void onUnarchiveGroup(selectedGroup.id)
                      .then(() => setToast(t(data.locale, 'groupUnarchived').replace('{name}', () => selectedGroup.name)))
                      .catch(() => undefined)
                  }
                />
              )}
            </>
          ) : null}
        </ScrollView>

        <BottomSheet
          visible={inviteOpen}
          title={t(data.locale, 'inviteTitle')}
          onClose={() => setInviteOpen(false)}
          testID="group-invite-sheet"
        >
          <InviteCard
            group={selectedGroup}
            locale={data.locale}
            signedIn={signedIn}
            bare
          />
        </BottomSheet>
        {editOpen ? (
          <GroupEditSheet
            group={selectedGroup}
            photo={data.groupPhotos[selectedGroup.id]}
            locale={data.locale}
            signedIn={signedIn}
            onSave={(change) => onEditGroup(selectedGroup, change)}
            onClose={() => setEditOpen(false)}
          />
        ) : null}
        {settling ? (
          <SettleConfirm
            locale={data.locale}
            name={settling.name}
            debts={settling.debts}
            placeName={() => selectedGroup.name}
            createdBy={data.currentUserId}
            onSettle={onSettle}
            onOpenSettleUp={(d) => {
              setSettling(null);
              onNavigate({
                name: 'settleUp',
                groupId: selectedGroup.id,
                fromId: d.theyOweMinor > 0 ? d.theirId : d.myId,
                toId: d.theyOweMinor > 0 ? d.myId : d.theirId,
                suggestedAmountMinor: Math.abs(d.theyOweMinor),
                currency: d.currency,
              });
            }}
            onClose={() => setSettling(null)}
          />
        ) : null}
        <View style={styles.toast} pointerEvents="none">
          <Snackbar visible={toast !== null} message={toast ?? ''} testID="group-toast" />
        </View>
      </View>
    );
  }

  const q = query.trim().toLowerCase();
  const visible = data.groups.filter(
    (g) =>
      !q ||
      g.name.toLowerCase().includes(q) ||
      data.groupMembers.some((m) => m.groupId === g.id && m.displayName.toLowerCase().includes(q))
  );

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.container} testID="groups-screen" keyboardShouldPersistTaps="handled">
        <PageTitle
          title={t(data.locale, 'navGroups')}
          testID="groups-count-badge"
          right={
            <View style={styles.titleActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setJoinOpen(true)}
                style={[styles.outlinePill, { backgroundColor: colors.surface, borderColor: colors.border }]}
                accessibilityLabel="Join a group"
                testID="groups-join-open-btn"
              >
                <LogIn color={colors.primary} size={16} />
                {compact ? null : <Text style={[styles.outlinePillText, { color: colors.primary }]}>Join</Text>}
              </Pressable>
              <PillAction
                label={compact ? 'New' : 'New Group'}
                icon={(c) => <Plus color={c} size={18} />}
                onPress={() => setCreateOpen(true)}
                testID="groups-new-open-btn"
              />
            </View>
          }
        />

        <JoinCard locale={data.locale} signedIn={signedIn} section="invitations" onJoined={onJoined} />

        {data.groups.length > 0 ? (
          <View style={[styles.search, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
            <Search color={colors.textMuted} size={18} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Filter groups by name or member..."
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.text }]}
              autoCapitalize="none"
              testID="groups-search-input"
            />
          </View>
        ) : null}

        {data.groups.length === 0 ? (
          <Card>
            <EmptyState
              title="No groups yet"
              description="Create a group for trips, households, or shared bills."
              testID="groups-empty-state"
            />
          </Card>
        ) : (
          <View style={styles.list} testID="groups-list-card">
            {visible.map((g, idx) => {
              const count = data.groupMembers.filter((m) => m.groupId === g.id).length;
              const cur = groupCurrency(g);
              const myBal =
                computeConvertedNetBalances(
                  data.ledgerEntries.filter((e) => e.groupId === g.id),
                  cur,
                  data.ledgerEntries
                )[data.currentUserId] ?? 0;
              return (
                <Pressable
                  key={g.id}
                  accessibilityRole="button"
                  onPress={() => onSelectGroup(g.id)}
                  style={[styles.row, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
                  testID={`group-item-${idx}`}
                >
                  <GroupBadge group={g} photo={data.groupPhotos[g.id]} />
                  <View style={styles.flex}>
                    <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                      {g.name}
                    </Text>
                    <Text style={[styles.subtle, { color: colors.textMuted }]} numberOfLines={1}>
                      {count} member{count === 1 ? '' : 's'} • {modeSubtitle(g)}
                    </Text>
                  </View>
                  <View style={styles.rowAmount}>
                    <Amount
                      amountMinor={Math.abs(myBal)}
                      currency={cur} symbol={plainSymbol(cur)}
                      direction={myBal > 0 ? 'owed' : myBal < 0 ? 'owe' : 'neutral'}
                      size="body"
                      align="end"
                    />
                    <Text style={[styles.subtle, { color: colors.textMuted }]}>
                      {myBal === 0 ? 'settled' : myBal > 0 ? 'you are owed' : 'you owe'}
                    </Text>
                  </View>
                  {!g.archivedAt ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Add expense in ${g.name}`}
                      hitSlop={8}
                      onPress={() =>
                        // The quick sheet saves at rate 1.0, so foreign-currency trips use the full screen.
                        cur === data.homeCurrency
                          ? setQuickGroupId(g.id)
                          : onNavigate({ name: 'addExpense', defaultGroupId: g.id })
                      }
                      style={[styles.quickAdd, { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}
                      testID={`group-quick-add-${idx}`}
                    >
                      <Plus color={colors.primary} size={18} />
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}
            {visible.length === 0 ? (
              <Text style={[styles.empty, { color: colors.textMuted }]}>No groups match "{query}".</Text>
            ) : null}
          </View>
        )}
      </ScrollView>
      {listSheets}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  container: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.md,
    paddingBottom: tokens.layout.bottomBarSpace,
    gap: tokens.spacing.sm + tokens.spacing.xs,
  },
  subtle: { fontSize: tokens.typography.sizes.caption },
  empty: { fontSize: tokens.typography.sizes.body - 1, marginTop: tokens.spacing.xs },
  fieldLabel: { fontSize: tokens.typography.sizes.caption, fontWeight: tokens.typography.weights.semibold },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  outlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs + 2,
    minHeight: 38,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  outlinePillText: { fontSize: tokens.typography.sizes.body - 1, fontWeight: tokens.typography.weights.bold },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.md,
    minHeight: 44,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: tokens.typography.sizes.body - 1, paddingVertical: tokens.spacing.sm },
  list: { gap: tokens.spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm + tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: tokens.spacing.sm + tokens.spacing.xs,
    borderRadius: tokens.radius.lg,
    borderWidth: 1,
  },
  initial: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialText: { fontSize: tokens.typography.sizes.body, fontWeight: tokens.typography.weights.bold },
  rowName: { fontSize: tokens.typography.sizes.body, fontWeight: tokens.typography.weights.bold },
  rowAmount: { alignItems: 'flex-end' },
  quickAdd: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacing.xs + 2 },
  miniTag: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm + 2,
    paddingVertical: 3,
  },
  miniTagText: { fontSize: tokens.typography.sizes.caption, fontWeight: tokens.typography.weights.bold },
  inviteBtn: { paddingVertical: tokens.spacing.xs + 2 },
  pillRow: { flexDirection: 'row', gap: tokens.spacing.sm },
  pill: {
    minHeight: 38,
    paddingHorizontal: tokens.spacing.md,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillGrow: { flex: 1, paddingHorizontal: tokens.spacing.sm },
  pillText: { fontSize: tokens.typography.sizes.body - 1, fontWeight: tokens.typography.weights.semibold },
  tag: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 2,
    flexShrink: 0,
  },
  tagText: { fontSize: tokens.typography.sizes.caption - 1, fontWeight: tokens.typography.weights.bold },
  sheetActions: { flexDirection: 'row', gap: tokens.spacing.sm, marginTop: tokens.spacing.xs },
  sheetSubRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spacing.sm },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm + tokens.spacing.xs },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs },
  pen: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  toast: { position: 'absolute', left: tokens.spacing.md, right: tokens.spacing.md, bottom: tokens.layout.bottomBarSpace },
  detailName: { fontSize: tokens.typography.sizes.title, fontWeight: tokens.typography.weights.bold },
  hero: { padding: tokens.spacing.md + tokens.spacing.xs, gap: tokens.spacing.md },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spacing.sm },
  heroLabel: { fontSize: tokens.typography.sizes.caption, fontWeight: tokens.typography.weights.semibold },
  heroStatus: { fontSize: tokens.typography.sizes.caption, fontWeight: tokens.typography.weights.semibold },
  spendChip: {
    borderRadius: tokens.radius.md,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: tokens.spacing.sm,
    alignItems: 'flex-end',
  },
  spendLabel: { fontSize: tokens.typography.sizes.caption - 1, fontWeight: tokens.typography.weights.semibold },
  spendValue: { fontSize: tokens.typography.sizes.body, fontWeight: tokens.typography.weights.bold },
  heroActions: { flexDirection: 'row', gap: tokens.spacing.sm },
  heroBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.xs,
    minHeight: 44,
    borderRadius: tokens.radius.pill,
  },
  heroBtnText: { fontSize: tokens.typography.sizes.body, fontWeight: tokens.typography.weights.bold },
  segment: { flexDirection: 'row', borderRadius: tokens.radius.pill, borderWidth: 1, padding: tokens.spacing.xs },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: tokens.spacing.sm,
    borderRadius: tokens.radius.pill,
  },
  segmentText: { fontSize: tokens.typography.sizes.caption + 1, fontWeight: tokens.typography.weights.bold },
  panel: {
    borderWidth: 1,
    borderRadius: tokens.radius.lg,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  cardTitle: { fontSize: tokens.typography.sizes.subtitle, fontWeight: tokens.typography.weights.bold },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: tokens.spacing.sm + 2,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
  },
  expenseTitleRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs + 2 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: tokens.spacing.sm + 2,
  },
  removeBtn: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm + 2,
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { fontSize: tokens.typography.sizes.caption, fontWeight: tokens.typography.weights.bold },
  addMemberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    borderTopWidth: 1,
    paddingTop: tokens.spacing.sm + tokens.spacing.xs,
  },
  inlineInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    fontSize: tokens.typography.sizes.body - 1,
  },
  addSmall: {
    minHeight: 40,
    paddingHorizontal: tokens.spacing.md,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineForm: { marginTop: tokens.spacing.xs, gap: tokens.spacing.sm },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  archiveBtn: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archiveText: { fontSize: tokens.typography.sizes.body, fontWeight: tokens.typography.weights.bold },
});
