import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, Check, Plus, Search } from 'lucide-react-native';
import { computePairwiseLedger, openTotals, pairwiseOpenDebts, type LedgerEntry, type OpenDebt, type PairwiseLedger } from '@divitap/core';
import { Amount, BottomSheet, Button, Card, EmptyState, Input, ListItem, PillAction, SlideToSettle, compactText, tokens, useTheme } from '@divitap/ui';
import { FriendLinkCode } from '../components/FriendLinkCode';
import { GrowingRows, GrowingScrollView } from '../components/GrowingList';
import { HeroCard } from '../components/HeroCard';
import { PageTitle } from '../components/PageTitle';
import { BADGE_SIZE } from '../components/GroupBadge';
import { LetterAvatar } from '../components/LetterAvatar';
import { SettleConfirm } from '../components/SettleConfirm';
import { plainSymbol } from '../utils/money';
import { t, useT, type TranslationKey } from '../i18n';
import type { AppDataSnapshot, Route } from '../types/navigation';
import type { LocalFriend } from '../data/localDb';
import { formatMinorPlain } from '../utils/formatting';

export interface FriendsScreenProps {
  data: AppDataSnapshot;
  selectedFriendId: string | null;
  onSelectFriend: (friendId: string | null) => void;
  onAddFriend: (displayName: string, placeholderEmail: string | null) => Promise<void>;
  onClaimFriend: (friendId: string, email: string) => Promise<void>;
  onRemoveFriend: (friendId: string) => Promise<void>;
  /** Saves all of them or none. */
  onSettle: (entries: LedgerEntry[]) => Promise<void>;
  onNavigate: (route: Route) => void;
}

const norm = (s: string) => s.trim().toLowerCase();

/** "Settled", "owes you" or "you owe", for a balance seen from your side (positive: they owe you). */
function balanceLabel(netMinor: number): TranslationKey {
  if (netMinor > 0) return 'uiOwesYou';
  if (netMinor < 0) return 'uiYouOwe';
  return 'uiSettled';
}

export function FriendsScreen({
  data,
  selectedFriendId,
  onSelectFriend,
  onAddFriend,
  onClaimFriend,
  onRemoveFriend,
  onSettle,
  onNavigate,
}: FriendsScreenProps) {
  const tr = useT();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [tab, setTab] = useState<'ledger' | 'profile'>('ledger');
  const [busy, setBusy] = useState(false);
  const [settling, setSettling] = useState<LocalFriend | null>(null);

  // Also reached with Android's back gesture, so the next friend never opens on the last one's tab.
  useEffect(() => {
    if (!selectedFriendId) setTab('ledger');
  }, [selectedFriendId]);

  const myIds = useMemo(() => {
    const ids = new Set([data.currentUserId]);
    for (const m of data.groupMembers) if (m.userId === data.currentUserId) ids.add(m.id);
    return ids;
  }, [data.currentUserId, data.groupMembers]);

  // A member counts as the same person when the account matches or, for a friend who has not connected one,
  // when the name matches exactly. The ledger names the group, so a wrong match is visible.
  const ledgerFor = useMemo(() => {
    const cache = new Map<string, PairwiseLedger & { readonly debts: OpenDebt[] }>();
    return (f: LocalFriend) => {
      const hit = cache.get(f.id);
      if (hit) return hit;
      const theirIds = new Set([f.id]);
      if (f.friendUserId) theirIds.add(f.friendUserId);
      for (const m of data.groupMembers) {
        if (m.userId === data.currentUserId) continue;
        const sameAccount = f.friendUserId !== null && m.userId === f.friendUserId;
        if (sameAccount || norm(m.displayName) === norm(f.displayName)) {
          theirIds.add(m.id);
          if (m.userId) theirIds.add(m.userId);
        }
      }
      const result = {
        ...computePairwiseLedger(data.ledgerEntries, myIds, theirIds, data.homeCurrency),
        debts: pairwiseOpenDebts(data.ledgerEntries, myIds, theirIds),
      };
      cache.set(f.id, result);
      return result;
    };
  }, [data.currentUserId, data.groupMembers, data.homeCurrency, data.ledgerEntries, myIds]);

  const groupName = (groupId: string | null) =>
    groupId ? data.groups.find((g) => g.id === groupId)?.name ?? tr('bentoGroup') : tr('uiDirect11');

  const handleAdd = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onAddFriend(name.trim(), email.trim() || null);
      setName('');
      setEmail('');
      setAddOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const Initial = ({ label }: { label: string }) => <LetterAvatar name={label} size={BADGE_SIZE} large />;

  const selectedFriend = data.friends.find((f) => f.id === selectedFriendId) ?? null;

  if (selectedFriend) {
    const friend = selectedFriend;
    const ledger = ledgerFor(friend);
    const net = ledger.netMinor;
    // Settle Up records a direct payment; group debts are settled inside their group.
    const direct = ledger.items.filter((i) => i.groupId === null).reduce((acc, i) => acc + (i.deltaMinor ?? 0), 0);
    const inGroups = net - direct;
    const sharedGroups = new Set(ledger.items.map((i) => i.groupId).filter((g): g is string => g !== null));

    const handleRemove = () => {
      if (net !== 0 || ledger.unconverted.length > 0) {
        Alert.alert(tr('uiSettleUpFirst'), tr('uiYouAnd0StillHaveA', friend.displayName));
        return;
      }
      Alert.alert(tr('uiRemoveFriend'), tr('ui0WillDisappearFromYourFriends', friend.displayName), [
        { text: tr('authCancel'), style: 'cancel' },
        {
          text: tr('uiRemove'),
          style: 'destructive',
          onPress: () => void onRemoveFriend(friend.id).then(() => onSelectFriend(null)),
        },
      ]);
    };

    return (
      <View style={styles.root} testID="friend-detail-screen">
        <GrowingScrollView contentContainerStyle={styles.container}>
          <View style={styles.detailHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('uiBack')}
              onPress={() => onSelectFriend(null)}
              style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              testID="friend-detail-back-btn"
            >
              <ArrowLeft color={colors.text} size={20} />
            </Pressable>
            <Initial label={friend.displayName} />
            <View style={styles.flex}>
              <Text style={[styles.detailName, { color: colors.text }]} numberOfLines={1}>
                {friend.displayName}
              </Text>
              <Text style={[styles.subtle, { color: colors.textMuted }]}>
                {sharedGroups.size === 1 ? tr('uiDirect111SharedGroup') : sharedGroups.size > 1 ? tr('uiDirect110SharedGroups', sharedGroups.size) : tr('uiDirect11')}
              </Text>
            </View>
          </View>

          <HeroCard style={styles.hero} testID="friend-balance-card">
            <View style={styles.heroTop}>
              <View style={styles.flex}>
                <Text style={[styles.heroLabel, { color: colors.onHero }]}>{tr('uiBalanceWith0', friend.displayName)}</Text>
                <Amount
                  amountMinor={Math.abs(net)}
                  currency={data.homeCurrency} symbol={plainSymbol(data.homeCurrency)}
                  size="display"
                  align="start"
                  color={colors.onHero}
                  testID="friend-balance-amount"
                />
                <Text style={[styles.heroStatus, { color: colors.onHero }]}>
                  {net === 0
                    ? tr('uiAllSettledUpIn0', plainSymbol(data.homeCurrency))
                    : net > 0
                      ? tr('ui0OwesYou', friend.displayName)
                      : tr('uiYouOwe0', friend.displayName)}
                </Text>
              </View>
              <View style={[styles.entriesChip, { backgroundColor: colors.background }]}>
                <Text style={[styles.entriesLabel, { color: colors.textMuted }]}>{tr('uiSharedEntries')}</Text>
                <Text style={[styles.entriesValue, { color: colors.text }]}>
                  {ledger.items.length === 1 ? tr('ui1Item') : tr('ui0Items', ledger.items.length)}
                </Text>
              </View>
            </View>
            {inGroups !== 0 ? (
              <Text style={[styles.heroBreakdown, { color: colors.onHero }]} testID="friend-balance-breakdown">{tr('uiDirect0InGroups1', formatMinorPlain(direct, data.homeCurrency), formatMinorPlain(inGroups, data.homeCurrency))}</Text>
            ) : null}
            <View style={styles.heroActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => onNavigate({ name: 'addExpense', defaultFriendId: friend.id })}
                style={[styles.heroBtn, { backgroundColor: colors.text }]}
                testID="friend-detail-add-expense-btn"
              >
                <Plus color={colors.background} size={18} />
                <Text {...compactText} style={[styles.heroBtnText, { color: colors.background }]}>{tr('quickAddBtn')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  // The direct balance in its own currency, home currency first. A group debt gives only its currency and direction.
                  const directDebts = ledger.debts.filter((d) => d.groupId === null);
                  const d = directDebts.find((x) => x.currency === data.homeCurrency) ?? directDebts[0];
                  const open = d ?? openTotals(ledger.debts)[0];
                  const theyPay = open !== undefined && open.theyOweMinor > 0;
                  onNavigate({
                    name: 'settleUp',
                    friendId: friend.id,
                    fromId: theyPay ? friend.id : data.currentUserId,
                    toId: theyPay ? data.currentUserId : friend.id,
                    suggestedAmountMinor: d ? Math.abs(d.theyOweMinor) : undefined,
                    currency: open?.currency ?? data.homeCurrency,
                  });
                }}
                style={[styles.heroBtn, { backgroundColor: colors.background }]}
                testID="friend-detail-settle-btn"
              >
                <Check color={colors.text} size={18} />
                <Text {...compactText} style={[styles.heroBtnText, { color: colors.text }]}>{tr('uiSettleUp')}</Text>
              </Pressable>
            </View>
          </HeroCard>

          <View style={[styles.segment, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {(['ledger', 'profile'] as const).map((key) => {
              const active = tab === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setTab(key)}
                  style={[styles.segmentItem, active && { backgroundColor: colors.primaryFill }]}
                  testID={`friend-tab-${key}`}
                >
                  <Text {...compactText} style={[styles.segmentText, { color: active ? colors.onPrimary : colors.textMuted }]}>
                    {key === 'ledger' ? tr('uiSharedLedger') : tr('uiProfileSettings')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {tab === 'ledger' ? (
            <Card testID="friend-shared-ledger">
              <Text style={[styles.sectionTitle, { color: colors.text }]}>{tr('uiSharedLedger')}</Text>
              <Text style={[styles.subtle, { color: colors.textMuted }]}>{tr('uiDirectBillsSharedGroupsAndSettlements', plainSymbol(data.homeCurrency))}</Text>
              {ledger.unconverted.length > 0 ? (
                <Text style={[styles.subtle, { color: colors.warning }]} testID="friend-not-converted">
                  {t(data.locale, 'balanceNotConverted').replace('{currencies}', ledger.unconverted.join(', '))}
                </Text>
              ) : null}
              {ledger.items.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textMuted }]}>{tr('uiNoExpensesWith0Yet', friend.displayName)}</Text>
              ) : (
                <GrowingRows rows={ledger.items}>
                  {(item, idx) => {
                  const date = new Date(item.createdAtMs).toLocaleDateString(data.locale, { month: 'short', day: 'numeric' });
                  const delta = item.deltaMinor ?? 0;
                  const who =
                    item.deltaMinor === null
                      ? t(data.locale, 'balanceNotConverted').replace('{currencies}', item.currency)
                      : delta > 0
                        ? tr('ui0OwesYou1', friend.displayName, formatMinorPlain(delta, data.homeCurrency))
                        : delta < 0
                          ? tr('uiYouOwe0', formatMinorPlain(-delta, data.homeCurrency))
                          : tr('uiEven');
                  const shares =
                    item.kind === 'SETTLEMENT'
                      ? tr('uiSettlement')
                      : tr('uiYou012', formatMinorPlain(item.myShareMinor, item.currency), friend.displayName, formatMinorPlain(item.theirShareMinor, item.currency));
                  return (
                    <ListItem
                      key={item.rootId}
                      title={item.description || (item.kind === 'SETTLEMENT' ? tr('uiSettlement') : tr('uiExpense'))}
                      subtitle={`${date} · ${groupName(item.groupId)}\n${shares}\n${who}`}
                      testID={`friend-expense-item-${idx}`}
                      right={
                        <Amount
                          amountMinor={item.amountMinor}
                          currency={item.currency} symbol={plainSymbol(item.currency)}
                          direction={delta > 0 ? 'owed' : delta < 0 ? 'owe' : 'neutral'}
                        />
                      }
                      onPress={() => onNavigate({ name: 'expenseDetail', rootEntryId: item.rootId })}
                    />
                  );
                  }}
                </GrowingRows>
              )}
            </Card>
          ) : (
            <>
              <Card testID="claim-placeholder-card">
                <Text style={[styles.sectionTitle, { color: colors.text }]}>{tr('uiContactDetails')}</Text>
                <Text style={[styles.subtle, { color: colors.textMuted }]}>
                  {friend.placeholderEmail ?? tr('uiNoEmailLinked')}
                </Text>
                {friend.ownerUserId === data.currentUserId ? (
                  <View style={styles.emailRow}>
                    <View style={styles.flex}>
                      <Input
                        label=""
                        value={contactEmail}
                        onChangeText={setContactEmail}
                        placeholder={tr('uiAddOrUpdateEmail')}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        testID="claim-friend-email-input"
                      />
                    </View>
                    <Button
                      label={tr('profileSaveBtn')}
                      disabled={busy || !contactEmail.trim()}
                      testID="claim-friend-btn"
                      onPress={() => {
                        setBusy(true);
                        void onClaimFriend(friend.id, contactEmail.trim())
                          .then(() => setContactEmail(''))
                          .finally(() => setBusy(false));
                      }}
                    />
                  </View>
                ) : null}
                <FriendLinkCode key={friend.id} friend={friend} locale={data.locale} signedIn={data.authEmail !== null} />
              </Card>
              <Button label={tr('uiRemoveFriendV2')} variant="destructive" testID="friend-detail-remove-btn" onPress={handleRemove} />
            </>
          )}
        </GrowingScrollView>
      </View>
    );
  }

  const q = norm(query);
  const visible = q
    ? data.friends.filter((f) => norm(f.displayName).includes(q) || norm(f.placeholderEmail ?? '').includes(q))
    : data.friends;

  return (
    <View style={styles.root}>
      <GrowingScrollView contentContainerStyle={styles.container} testID="friends-screen">
        <PageTitle
          title={t(data.locale, 'navFriends')}
          badge={data.friends.length > 0 ? (data.friends.length === 1 ? tr('ui1Friend') : tr('ui0Friends', data.friends.length)) : undefined}
          testID="friends-count-badge"
          right={
            <PillAction label={tr('uiAddFriend')} icon={(c) => <Plus color={c} size={18} />} onPress={() => setAddOpen(true)} testID="friends-add-open-btn" />
          }
        />

        {data.friends.length > 0 ? (
          <View style={[styles.search, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
            <Search color={colors.textMuted} size={18} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={tr('uiFilterFriendsByNameOrEmail')}
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.text }]}
              autoCapitalize="none"
              testID="friends-search-input"
            />
          </View>
        ) : null}

        {data.friends.length === 0 ? (
          <Card>
            <EmptyState
              title={tr('uiNoFriendsAddedYet')}
              description={tr('uiAddAFriendEvenWithoutAn')}
              testID="friends-empty-state"
            />
          </Card>
        ) : (
          <View style={styles.list} testID="friends-list-card">
            <GrowingRows rows={visible}>
              {(f, idx) => {
              const { netMinor: net, debts } = ledgerFor(f);
              return (
                <SlideToSettle
                  key={f.id}
                  label={t(data.locale, 'settleSlideLabel')}
                  disabled={openTotals(debts).length === 0}
                  onSlide={() => setSettling(f)}
                  testID={`friend-slide-${idx}`}
                >
                {(a11y) => (
                <Pressable
                  {...a11y}
                  accessibilityRole="button"
                  onPress={() => onSelectFriend(f.id)}
                  style={[styles.row, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
                  testID={`friend-item-${idx}`}
                >
                  <Initial label={f.displayName} />
                  <View style={styles.flex}>
                    <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                      {f.displayName}
                    </Text>
                    <Text style={[styles.subtle, { color: colors.textMuted }]}>{tr('uiDirect11')}</Text>
                  </View>
                  <View style={styles.rowAmount}>
                    <Amount
                      amountMinor={Math.abs(net)}
                      currency={data.homeCurrency} symbol={plainSymbol(data.homeCurrency)}
                      direction={net > 0 ? 'owed' : net < 0 ? 'owe' : 'neutral'}
                      size="body"
                      align="end"
                    />
                    <Text style={[styles.rowStatus, { color: colors.textMuted }]}>{tr(balanceLabel(net))}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr('uiAddExpenseWith0', f.displayName)}
                    hitSlop={8}
                    onPress={() => onNavigate({ name: 'addExpense', defaultFriendId: f.id })}
                    style={[styles.quickAdd, { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}
                    testID={`friend-quick-add-${idx}`}
                  >
                    <Plus color={colors.primary} size={18} />
                  </Pressable>
                </Pressable>
                )}
                </SlideToSettle>
              );
              }}
            </GrowingRows>
            {visible.length === 0 ? (
              <Text style={[styles.empty, { color: colors.textMuted }]}>{tr('uiNoFriendsMatch0', query)}</Text>
            ) : null}
          </View>
        )}
      </GrowingScrollView>

      {settling ? (
        <SettleConfirm
          locale={data.locale}
          name={settling.displayName}
          debts={ledgerFor(settling).debts}
          placeName={(id) => (id ? groupName(id) : t(data.locale, 'settleDirect'))}
          createdBy={data.currentUserId}
          onSettle={onSettle}
          onOpenSettleUp={(d) => {
            const friendId = settling.id;
            setSettling(null);
            onNavigate({
              name: 'settleUp',
              friendId,
              groupId: d.groupId ?? undefined,
              fromId: d.theyOweMinor > 0 ? d.theirId : d.myId,
              toId: d.theyOweMinor > 0 ? d.myId : d.theirId,
              suggestedAmountMinor: Math.abs(d.theyOweMinor),
              currency: d.currency,
            });
          }}
          onClose={() => setSettling(null)}
        />
      ) : null}

      <BottomSheet visible={addOpen} title={tr('uiAddFriend')} onClose={() => setAddOpen(false)} hideDone testID="add-friend-sheet">
        <Text style={[styles.subtle, { color: colors.textMuted }]}>{tr('uiTrack11ExpensesAndDirect', plainSymbol(data.homeCurrency))}</Text>
        <Input label={tr('profileNameLabel')} value={name} onChangeText={setName} placeholder={tr('uiEGJordan')} testID="friend-name-input" />
        <Input
          label={tr('uiEmailOptional')}
          value={email}
          onChangeText={setEmail}
          placeholder="jordan@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          testID="friend-email-input"
        />
        <View style={styles.sheetActions}>
          <Button label={tr('authCancel')} variant="destructive" onPress={() => setAddOpen(false)} testID="add-friend-cancel-btn" />
          <Button
            label={tr('uiAddFriend')}
            disabled={busy || !name.trim()}
            style={styles.flex}
            testID="add-friend-btn"
            onPress={() => void handleAdd()}
          />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  container: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.md,
    paddingBottom: tokens.layout.bottomBarSpace,
    gap: tokens.spacing.sm + tokens.spacing.xs,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
  },
  subtle: {
    fontSize: tokens.typography.sizes.caption,
  },
  empty: {
    fontSize: tokens.typography.sizes.body,
    marginTop: tokens.spacing.sm,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.md,
    minHeight: 48,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: tokens.typography.sizes.body,
    paddingVertical: tokens.spacing.sm,
  },
  list: {
    gap: tokens.spacing.sm,
  },
  // The same as a row in Groups.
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
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialText: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  rowName: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  rowAmount: {
    alignItems: 'flex-end',
  },
  rowStatus: {
    fontSize: tokens.typography.sizes.caption,
  },
  quickAdd: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailName: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
  },
  hero: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.md,
  },
  heroLabel: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
  },
  heroStatus: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
  },
  heroBreakdown: {
    fontSize: tokens.typography.sizes.caption,
  },
  entriesChip: {
    borderRadius: tokens.radius.md,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    alignItems: 'center',
  },
  entriesLabel: {
    fontSize: tokens.typography.sizes.caption,
  },
  entriesValue: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  heroActions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  heroBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.xs,
    minHeight: 48,
    borderRadius: tokens.radius.pill,
  },
  heroBtnText: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    padding: tokens.spacing.xs,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: tokens.spacing.sm,
    borderRadius: tokens.radius.pill,
  },
  segmentText: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: tokens.spacing.sm,
  },
  sheetActions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
});
