import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { LogIn, Plus, Search } from 'lucide-react-native';
import { computeConvertedNetBalances, splitEqual, type LedgerEntry } from '@divitap/core';
import { Amount, BottomSheet, Button, Card, EmptyState, Input, PillAction, compactText, useTheme } from '@divitap/ui';
import { GroupBadge } from '../components/GroupBadge';
import { JoinCard } from '../components/GroupInvites';
import { createUuidV4, parseMajorToMinor } from '../utils/formatting';
import type { GroupMode, LocalGroup } from '../data/localDb';
import type { GroupChange } from '../data/repository';
import { t, useT } from '../i18n';
import { PageTitle } from '../components/PageTitle';
import { plainSymbol } from '../utils/money';
import type { AppDataSnapshot, Route } from '../types/navigation';
import { forgetExpensesView } from '../components/groups/GroupExpenses';
import { GROUP_MODES, groupCurrency, groupSubtitle, Pill, Tag } from '../components/groups/parts';
import { styles } from '../components/groups/styles';
import { GrowingRows, GrowingScrollView } from '../components/GrowingList';
import { GroupDetail } from './GroupDetail';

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

export function GroupsScreen(props: GroupsScreenProps) {
  const tr = useT();
  const { data, selectedGroupId, onSelectGroup, onCreateGroup, onQuickAddExpense, onNavigate, joinCode, onJoinClosed, onJoined } = props;
  const { colors } = useTheme();
  const compact = useWindowDimensions().width < 400;
  const [groupName, setGroupName] = useState('');
  const [initialMembers, setInitialMembers] = useState('');
  const [newGroupMode, setNewGroupMode] = useState<GroupMode>('standard');
  const [newTripCurrency, setNewTripCurrency] = useState(data.homeCurrency);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(Boolean(joinCode));
  const [quickGroupId, setQuickGroupId] = useState<string | null>(null);
  const [quickDesc, setQuickDesc] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);

  useEffect(() => {
    if (joinCode) setJoinOpen(true);
  }, [joinCode]);

  // Also reached with Android's back gesture.
  useEffect(() => {
    if (!selectedGroupId) forgetExpensesView();
  }, [selectedGroupId]);

  const closeJoin = () => {
    setJoinOpen(false);
    onJoinClosed();
  };
  const signedIn = Boolean(data.authEmail) && data.identityState !== 'other-account';
  const selectedGroup = data.groups.find((g) => g.id === selectedGroupId) ?? null;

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
    const cur = groupCurrency(quickGroup, data.homeCurrency);
    const total = parseMajorToMinor(quickAmount, cur, data.locale);
    if (!quickDesc.trim()) {
      setQuickError(tr('uiEnterADescription'));
      return;
    }
    if (total === null || total <= 0) {
      setQuickError(tr('uiEnterAPositiveAmount'));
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
      <BottomSheet visible={createOpen} title={tr('uiNewSharedGroup')} onClose={() => setCreateOpen(false)} hideDone testID="create-group-card">
        <Text style={[styles.subtle, { color: colors.textMuted }]}>{tr('uiSplitBillsForTripsHouseholdsOr')}</Text>
        <Input label={tr('uiGroupName')} value={groupName} onChangeText={setGroupName} placeholder={tr('uiEGMontrealTrip')} testID="group-name-input" />
        <Input
          label={tr('uiInitialMembersCommaSeparated')}
          value={initialMembers}
          onChangeText={setInitialMembers}
          placeholder={tr('uiEGSamMaya')}
          testID="group-members-input"
        />
        {data.friends.length > 0 ? (
          <View style={styles.quickRow}>
            <Text style={[styles.subtle, { color: colors.textMuted }]}>{tr('uiQuickAdd')}</Text>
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
                <Text {...compactText} style={[styles.miniTagText, { color: colors.primaryFill }]}>+ {f.displayName}</Text>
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
            label={tr('uiTripCurrencyIso')}
            value={newTripCurrency}
            onChangeText={setNewTripCurrency}
            placeholder="EUR"
            testID="create-group-trip-currency-input"
          />
        ) : null}
        <View style={styles.sheetActions}>
          <Button label={tr('authCancel')} variant="destructive" onPress={() => setCreateOpen(false)} testID="create-group-cancel-btn" />
          <Button
            label={tr('uiCreateGroup')}
            style={styles.flex}
            disabled={busy || !groupName.trim()}
            testID="create-group-btn"
            onPress={() => void handleCreate()}
          />
        </View>
      </BottomSheet>

      <BottomSheet visible={joinOpen} title={tr('uiJoinAGroup')} onClose={closeJoin} hideDone testID="join-group-sheet">
        <View style={styles.sheetSubRow}>
          <Text style={[styles.subtle, styles.flex, { color: colors.textMuted }]}>{tr('uiEnterA16CharacterInviteCode')}</Text>
          <Tag label={tr('uiInvite')} />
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

      <BottomSheet visible={quickGroup !== null} title={tr('uiAddGroupExpense')} onClose={closeQuick} hideDone testID="quick-group-expense-sheet">
        {quickGroup ? (
          <>
            <Text style={[styles.subtle, { color: colors.textMuted }]}>{tr('uiSplitEquallyAcross0MembersIn', memberIdsOf(quickGroup.id).length, quickGroup.name)}</Text>
            <Input label={tr('uiDescription')} value={quickDesc} onChangeText={setQuickDesc} placeholder={tr('uiEGInternetBill')} testID="quick-expense-desc-input" />
            <Input
              label={tr('uiTotalAmount0', plainSymbol(groupCurrency(quickGroup, data.homeCurrency)))}
              value={quickAmount}
              onChangeText={setQuickAmount}
              placeholder="60.00"
              keyboardType="decimal-pad"
              testID="quick-expense-amount-input"
            />
            {quickError ? <Text style={[styles.subtle, { color: colors.negative }]}>{quickError}</Text> : null}
            <View style={styles.sheetActions}>
              <Button label={tr('authCancel')} variant="destructive" onPress={closeQuick} testID="quick-expense-cancel-btn" />
              <Button
                label={tr('uiSaveExpense')}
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

  const { currentUserId, groups, homeCurrency, ledgerEntries } = data;
  const myBalances = useMemo(
    () =>
      new Map(
        groups.map((g) => {
          const entries = ledgerEntries.filter((e) => e.groupId === g.id);
          return [g.id, computeConvertedNetBalances(entries, groupCurrency(g, homeCurrency), ledgerEntries)[currentUserId] ?? 0] as const;
        })
      ),
    [currentUserId, groups, homeCurrency, ledgerEntries]
  );

  if (selectedGroup) return <GroupDetail key={selectedGroup.id} {...props} selectedGroup={selectedGroup} signedIn={signedIn} />;

  const q = query.trim().toLowerCase();
  const visible = data.groups.filter(
    (g) =>
      !q ||
      g.name.toLowerCase().includes(q) ||
      data.groupMembers.some((m) => m.groupId === g.id && m.displayName.toLowerCase().includes(q))
  );

  return (
    <View style={styles.root}>
      <GrowingScrollView contentContainerStyle={styles.container} testID="groups-screen" keyboardShouldPersistTaps="handled">
        <PageTitle
          title={t(data.locale, 'navGroups')}
          testID="groups-count-badge"
          right={
            <View style={styles.titleActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setJoinOpen(true)}
                style={[styles.outlinePill, { backgroundColor: colors.surface, borderColor: colors.border }]}
                accessibilityLabel={tr('joinTitle')}
                testID="groups-join-open-btn"
              >
                <LogIn color={colors.primary} size={16} />
                {compact ? null : <Text {...compactText} style={[styles.outlinePillText, { color: colors.primary }]}>{tr('joinBtn')}</Text>}
              </Pressable>
              <PillAction
                label={compact ? tr('uiNew') : tr('uiNewGroup')}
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
              placeholder={tr('uiFilterGroupsByNameOrMember')}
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
              title={tr('uiNoGroupsYet')}
              description={tr('uiCreateAGroupForTripsHouseholds')}
              testID="groups-empty-state"
            />
          </Card>
        ) : (
          <View style={styles.list} testID="groups-list-card">
            <GrowingRows rows={visible}>
              {(g, idx) => {
              const count = data.groupMembers.filter((m) => m.groupId === g.id).length;
              const cur = groupCurrency(g, data.homeCurrency);
              const myBal = myBalances.get(g.id) ?? 0;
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
                      {count === 1 ? tr('ui1Member0', groupSubtitle(g, data.locale)) : tr('ui0Members1', count, groupSubtitle(g, data.locale))}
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
                      {myBal === 0 ? tr('uiSettled') : myBal > 0 ? tr('uiYouAreOwed') : tr('uiYouOwe')}
                    </Text>
                  </View>
                  {!g.archivedAt ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr('uiAddExpenseIn0', g.name)}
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
            }}
            </GrowingRows>
            {visible.length === 0 ? (
              <Text style={[styles.empty, { color: colors.textMuted }]}>{tr('uiNoGroupsMatch0', query)}</Text>
            ) : null}
          </View>
        )}
      </GrowingScrollView>
      {listSheets}
    </View>
  );
}
