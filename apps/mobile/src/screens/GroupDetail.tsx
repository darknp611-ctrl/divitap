import React, { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { ArrowLeft, Check, Pencil, Plus, Share2 } from 'lucide-react-native';
import {
  activeSettlements,
  computeConvertedNetBalances,
  csvFileName,
  groupExpensesCsv,
  groupReport,
  listUnconvertedCurrencies,
  openTotals,
  pairwiseOpenDebts,
  resolveEffectiveExpenses,
  resolveRoot,
  simplifyDebts,
  type OpenDebt,
} from '@divitap/core';
import { Amount, Avatar, BottomSheet, Button, Input, SlideToSettle, Snackbar, Toggle, compactText, tokens, useTheme } from '@divitap/ui';
import { BalanceLinkCard } from '../components/BalanceLinkCard';
import { GroupCharts, GroupChartsLocked } from '../components/charts/GroupCharts';
import { GroupBadge } from '../components/GroupBadge';
import { GroupEditSheet } from '../components/GroupEditSheet';
import { HeroCard } from '../components/HeroCard';
import { InviteCard } from '../components/GroupInvites';
import type { LocalGroup } from '../data/localDb';
import { t, useT, type TranslationKey } from '../i18n';
import { confirmDestructive } from '../utils/confirm';
import { SettleConfirm } from '../components/SettleConfirm';
import { reportError } from '../observability';
import { plainMoney, plainSymbol } from '../utils/money';
import { reportTheme } from '../utils/reportTheme';
import { shareCsv } from '../utils/shareCsv';
import { reportWords, shareReport } from '../utils/shareReport';
import { GroupExpenses, type HistoryRow } from '../components/groups/GroupExpenses';
import { GROUP_MODES, groupCurrency, groupSubtitle, Pill, Tag } from '../components/groups/parts';
import { styles } from '../components/groups/styles';
import { GrowingScrollView } from '../components/GrowingList';
import type { GroupsScreenProps } from './GroupsScreen';

type DetailTab = 'expenses' | 'balances' | 'charts' | 'members' | 'settings';
const DETAIL_TABS: ReadonlyArray<{ id: DetailTab; label: TranslationKey }> = [
  { id: 'expenses', label: 'chartsCount' },
  { id: 'balances', label: 'repBalances' },
  { id: 'charts', label: 'uiCharts' },
  { id: 'members', label: 'uiMembers' },
  { id: 'settings', label: 'navSettings' },
];

/** One group: its balance on top, then expenses, balances, charts, members and settings. */
export function GroupDetail({
  data,
  signedIn,
  selectedGroup,
  onSelectGroup,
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
  onNavigate,
  chartsLocked,
}: Omit<GroupsScreenProps, 'selectedGroupId'> & { selectedGroup: LocalGroup; signedIn: boolean }) {
  const tr = useT();
  const { colors } = useTheme();
  const [detailTripCurrency, setDetailTripCurrency] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [settling, setSettling] = useState<{ readonly name: string; readonly debts: readonly OpenDebt[] } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [tab, setTab] = useState<DetailTab>('expenses');

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3_000);
    return () => clearTimeout(id);
  }, [toast]);


  const handleAddMember = async () => {
    if (!newMemberName.trim()) return;
    setBusy(true);
    try {
      await onAddMember(selectedGroup.id, newMemberName.trim());
      setNewMemberName('');
    } finally {
      setBusy(false);
    }
  };

  const members = data.groupMembers.filter((m) => m.groupId === selectedGroup.id);
  const nameMap = new Map<string, string>();
  const former = data.formerMembers.filter((m) => m.groupId === selectedGroup.id);
  for (const m of [...former, ...members]) nameMap.set(m.userId ?? m.id, m.displayName);
  nameMap.set(data.currentUserId, data.currentUserName);
  const nameOf = (id: string) =>
    id === data.currentUserId ? tr('uiYou') : nameMap.get(id) ?? t(data.locale, 'unknownMember');

  const groupEntries = data.ledgerEntries.filter((e) => e.groupId === selectedGroup.id);
  const displayCurrency = groupCurrency(selectedGroup, data.homeCurrency);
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
      <GrowingScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.detailHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('uiBack')}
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
              {members.length === 1 ? tr('ui1Member0', groupSubtitle(selectedGroup, data.locale)) : tr('ui0Members1', members.length, groupSubtitle(selectedGroup, data.locale))}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setInviteOpen(true)}
            style={[styles.outlinePill, { backgroundColor: colors.surface, borderColor: colors.border }]}
            testID="group-share-btn"
          >
            <Share2 color={colors.primaryFill} size={16} />
            <Text {...compactText} style={[styles.outlinePillText, { color: colors.primaryFill }]}>{tr('uiShare')}</Text>
          </Pressable>
        </View>

        <HeroCard style={styles.hero} testID="group-balance-card">
          <View style={styles.heroTop}>
            <View style={styles.flex}>
              <Text style={[styles.heroLabel, { color: colors.onHero }]}>{tr('uiYourGroupBalance')}</Text>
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
                  ? tr('uiAllSettledUpIn0', plainSymbol(displayCurrency))
                  : myBalance > 0
                    ? tr('uiYouAreOwedInThisGroup')
                    : tr('uiYouOweInThisGroup')}
              </Text>
              {unconverted.length > 0 ? (
                <Text style={[styles.heroStatus, { color: colors.onHero }]} testID="group-not-converted">
                  {t(data.locale, 'balanceNotConverted').replace('{currencies}', unconverted.join(', '))}
                </Text>
              ) : null}
            </View>
            <View style={[styles.spendChip, { backgroundColor: colors.background }]}>
              <Text style={[styles.spendLabel, { color: colors.textMuted }]}>{tr('uiTotalGroupSpend0', plainSymbol(displayCurrency))}</Text>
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
              <Text {...compactText} style={[styles.heroBtnText, { color: colors.background }]}>{tr('quickAddBtn')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => onNavigate({ name: 'settleUp', groupId: selectedGroup.id, currency: displayCurrency })}
              style={[styles.heroBtn, { backgroundColor: colors.background }]}
              testID="group-settle-up-btn"
            >
              <Check color={colors.text} size={18} />
              <Text {...compactText} style={[styles.heroBtnText, { color: colors.text }]}>{tr('uiSettleUp')}</Text>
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
                <Text {...compactText} style={[styles.segmentText, { color: active ? colors.onPrimary : colors.textMuted }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {tr(label)}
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
                        {totals.length === 0 ? <Text style={[styles.subtle, { color: colors.textMuted }]}>{tr('uiSettled')}</Text> : null}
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
            {pairs.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>{tr('uiAllSettledUpIn0V2', plainSymbol(displayCurrency))}</Text> : null}
          </View>
        ) : null}

        {tab === 'members' ? (
          <View style={sectionCard} testID="group-members-card">
            <View style={styles.cardHead}>
              <Text style={[styles.cardTitle, styles.flex, { color: colors.text }]}>{tr('uiGroupMembers')}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setInviteOpen(true)}
                style={[styles.miniTag, styles.inviteBtn, { borderColor: colors.primaryFill, backgroundColor: colors.primarySoft }]}
                testID="group-invite-open-btn"
              >
                <Text {...compactText} style={[styles.miniTagText, { color: colors.primaryFill }]}>{tr('uiInviteLink')}</Text>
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
                      {isMe ? tr('uiYou') : m.displayName}
                    </Text>
                    <Text style={[styles.subtle, { color: colors.textMuted }]}>
                      {m.userId ? tr('uiMember') : tr('uiPlaceholderMember')}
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
                      {bal === 0 ? tr('uiSettled') : bal > 0 ? tr('uiGetsBack') : tr('uiOwes')}
                    </Text>
                  </View>
                  {m.role !== 'owner' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr('uiRemove0', m.displayName)}
                      onPress={() =>
                        confirmDestructive(
                          data.locale,
                          tr('memberRemoveAsk', m.displayName),
                          tr('memberRemoveBody'),
                          tr('uiRemove'),
                          () => void onRemoveMember(m.id)
                        )
                      }
                      hitSlop={9}
                      style={[styles.removeBtn, { borderColor: colors.negative }]}
                      testID={`group-remove-member-${idx}`}
                    >
                      <Text style={[styles.removeText, { color: colors.negative }]}>{tr('uiRemove')}</Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
            <View style={[styles.addMemberRow, { borderTopColor: colors.border }]}>
              <TextInput
                value={newMemberName}
                onChangeText={setNewMemberName}
                placeholder={tr('uiAddMemberNameEGAlex')}
                placeholderTextColor={colors.textMuted}
                accessibilityLabel={tr('uiAddMemberName')}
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
                <Text {...compactText} style={[styles.pillText, { color: newMemberName.trim() ? colors.onPrimary : colors.textMuted }]}>{tr('uiAdd')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {tab === 'settings' ? (
          <>
            <View style={sectionCard} testID="group-mode-card">
              <Text style={[styles.cardTitle, { color: colors.text }]}>{t(data.locale, 'groupModeTitle')}</Text>
              <Text style={[styles.subtle, { color: colors.textMuted }]}>{groupSubtitle(selectedGroup, data.locale)}</Text>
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
                    label={tr('uiTripCurrencyIso')}
                    value={detailTripCurrency || selectedGroup.tripCurrency || data.homeCurrency}
                    onChangeText={setDetailTripCurrency}
                    placeholder="EUR"
                    testID="group-trip-currency-input"
                  />
                  <Button
                    label={tr('uiApplyTripCurrency')}
                    variant="secondary"
                    testID="group-trip-currency-apply-btn"
                    onPress={() => {
                      const clean =
                        detailTripCurrency.trim().toUpperCase() || selectedGroup.tripCurrency || data.homeCurrency;
                      void onUpdateGroupMode(selectedGroup.id, 'trip', clean);
                    }}
                  />
                  <View style={styles.summaryRow} testID="group-trip-summary">
                    <Text style={[styles.subtle, styles.flex, { color: colors.textMuted }]}>{tr('uiTripSpendSummary01Expense', plainSymbol(displayCurrency), resolvedExpenses.length)}</Text>
                    <Amount amountMinor={totalGroupSpendMinor} currency={displayCurrency} symbol={plainSymbol(displayCurrency)} size="body" />
                  </View>
                </View>
              ) : null}
              {selectedGroup.groupMode === 'household' ? (
                <View style={[styles.summaryRow, styles.inlineForm]} testID="group-household-summary">
                  <Text style={[styles.subtle, styles.flex, { color: colors.textMuted }]}>{tr('uiHouseholdUtilitiesRecurring0ActiveRecurring', activeRecurring, resolvedExpenses.length)}</Text>
                  <Amount amountMinor={totalGroupSpendMinor} currency={displayCurrency} symbol={plainSymbol(displayCurrency)} size="body" />
                </View>
              ) : null}
            </View>

            <View style={sectionCard} testID="group-balance-links-card">
              <View style={styles.cardHead}>
                <Text style={[styles.cardTitle, styles.flex, { color: colors.text }]}>
                  {t(data.locale, 'balanceLinksTitle')}
                </Text>
                <Tag label={tr('uiPublicView')} />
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
                <Text style={[styles.subtle, { color: colors.textMuted }]}>{tr('uiNoRecurringRulesForThisGroup')}</Text>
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
                    tr('groupArchiveAsk', selectedGroup.name),
                    tr('groupArchiveBody'),
                    tr('groupArchiveGo'),
                    () => {
                      void onArchiveGroup(selectedGroup.id);
                      onSelectGroup(null);
                    }
                  )
                }
                style={[styles.archiveBtn, { borderColor: colors.negative }]}
                testID="archive-group-btn"
              >
                <Text style={[styles.archiveText, { color: colors.negative }]}>{tr('uiArchiveGroup')}</Text>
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
      </GrowingScrollView>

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
