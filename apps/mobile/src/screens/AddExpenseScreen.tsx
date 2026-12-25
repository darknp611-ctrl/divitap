import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import {
  computeNextDueMs,
  convertAmountMinor,
  DEFAULT_EXCHANGE_RATE_MICROS,
  formatRateMicros,
  parseRateToMicros,
  suggestForMerchant,
  SUPPORTED_CURRENCIES,
  type LedgerEntry,
  type RecurrenceFrequency,
  type RecurringRule,
  type SplitType,
} from '@divitap/core';
import { fetchRateMicros } from '../data/fxRates';
import { Amount, Button, Card, Input, ListItem, compactText, useTheme } from '@divitap/ui';
import { CATEGORIES, categoryFromLabel, detectCategory } from '../data/categories';
import { CategoryOrb } from '../components/CategoryOrb';
import { AmountBox } from '../components/AmountBox';
import { bento, bentoBox, BentoTile } from '../components/BentoTile';
import { SlideIn } from '../components/SlideIn';
import { ScreenHeader } from '../components/ScreenHeader';
import { t, type TranslationKey, useT } from '../i18n';
import { useBackToClose } from '../utils/useBackToClose';
import type { AppDataSnapshot } from '../types/navigation';
import { plainMoney } from '../utils/money';
import { createUuidV4, formatMinorPlain, parseMajorToMinor } from '../utils/formatting';
import { CategorySheet } from '../components/expense/CategorySheet';
import { Pill, SectionHead } from '../components/expense/parts';
import { SplitModeCard } from '../components/expense/SplitModeCard';
import { styles } from '../components/expense/styles';
import { computeSplit, type SplitTexts } from '../utils/splitForm';

export interface AddExpenseScreenProps {
  data: AppDataSnapshot;
  captureId?: string;
  prefillAmountMinor?: number;
  prefillCurrency?: string;
  prefillDescription?: string;
  defaultGroupId?: string;
  defaultFriendId?: string;
  initialShareScope?: 'group' | 'friend';
  editTarget?: LedgerEntry;
  onQuickAddFriend: (displayName: string) => Promise<string>;
  onSaveExpense: (entry: LedgerEntry, confirmedCaptureId?: string) => Promise<void>;
  onCreateRecurringRule: (rule: Omit<RecurringRule, 'id'>) => Promise<void>;
  onBack: () => void;
}

const CURRENCIES = SUPPORTED_CURRENCIES;
const RECURRENCE_OPTIONS: ReadonlyArray<{
  readonly id: 'one_time' | RecurrenceFrequency;
  readonly labelKey: TranslationKey;
}> = [
  { id: 'one_time', labelKey: 'recurringOneTime' },
  { id: 'weekly', labelKey: 'recurringWeekly' },
  { id: 'biweekly', labelKey: 'recurringBiweekly' },
  { id: 'monthly', labelKey: 'recurringMonthly' },
  { id: 'yearly', labelKey: 'recurringYearly' },
];

export function AddExpenseScreen({
  data,
  captureId,
  prefillAmountMinor,
  prefillCurrency,
  prefillDescription,
  defaultGroupId,
  defaultFriendId,
  initialShareScope,
  editTarget,
  onQuickAddFriend,
  onSaveExpense,
  onCreateRecurringRule,
  onBack,
}: AddExpenseScreenProps) {
  const tr = useT();
  const { colors, categories } = useTheme();

  const initialAmount = editTarget
    ? formatMinorPlain(editTarget.amountMinor, editTarget.currency, data.locale)
    : prefillAmountMinor !== undefined && prefillAmountMinor > 0
    ? formatMinorPlain(prefillAmountMinor, prefillCurrency ?? data.homeCurrency, data.locale)
    : '';

  const [amountText, setAmountText] = useState(initialAmount);
  const [currency, setCurrency] = useState(
    editTarget?.currency ?? prefillCurrency ?? data.homeCurrency
  );
  // Empty until a rate is typed or fetched: a silent 1:1 would record the wrong debt.
  const [rateText, setRateText] = useState(
    editTarget && editTarget.exchangeRateMicros !== DEFAULT_EXCHANGE_RATE_MICROS
      ? formatRateMicros(editTarget.exchangeRateMicros)
      : ''
  );
  // An edit keeps the currency its rate was recorded against, which may be another member's home currency.
  const rateTarget =
    editTarget?.baseCurrency && currency === editTarget.currency ? editTarget.baseCurrency : data.homeCurrency;
  const [recurrence, setRecurrence] = useState<'one_time' | RecurrenceFrequency>('one_time');
  const [description, setDescription] = useState(
    editTarget?.description ?? prefillDescription ?? ''
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(() => {
    if (editTarget?.groupId) return editTarget.groupId;
    if (defaultGroupId) return defaultGroupId;
    if (initialShareScope === 'group') return data.groups.find((g) => !g.archivedAt)?.id ?? null;
    return null;
  });
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(() => {
    if (editTarget?.friendLinkId) return editTarget.friendLinkId;
    if (defaultFriendId) return defaultFriendId;
    if (initialShareScope === 'friend') return data.friends[0]?.id ?? null;
    return null;
  });
  // Opened from one friend: it stays between the two of you.
  const friendOnly = defaultFriendId !== undefined && !editTarget;
  // The original percents or items are not stored, so an uneven split opens as exact amounts.
  const [splitType, setSplitType] = useState<SplitType>(
    !editTarget?.splitType || editTarget.splitType === 'equal' ? 'equal' : 'exact'
  );
  const [quickFriendName, setQuickFriendName] = useState('');
  const [showCurrencies, setShowCurrencies] = useState(false);
  useBackToClose(showCurrencies, setShowCurrencies);
  // Which box of the bento grid is showing its choices.
  const [panel, setPanel] = useState<'place' | 'payer' | 'people' | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  const togglePanel = (next: 'place' | 'payer' | 'people') => setPanel((now) => (now === next ? null : next));
  useBackToClose(panel !== null, closePanel);
  const [category, setCategory] = useState(editTarget?.category ?? 'General');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [catAuto, setCatAuto] = useState(!editTarget);
  const [shareTab, setShareTab] = useState<'groups' | 'friends'>(() =>
    selectedFriendId || data.groups.every((g) => g.archivedAt) ? 'friends' : 'groups'
  );

  const availableParticipants = useMemo(() => {
    const list: Array<{ id: string; label: string }> = [
      { id: data.currentUserId, label: data.authEmail ? tr('ui0You', data.currentUserName) : tr('uiYou') },
    ];
    if (selectedGroupId) {
      for (const m of data.groupMembers.filter((gm) => gm.groupId === selectedGroupId)) {
        const pid = m.userId ?? m.id;
        if (!list.some((x) => x.id === pid)) {
          list.push({ id: pid, label: m.displayName });
        }
      }
    } else if (selectedFriendId) {
      const friend = data.friends.find((f) => f.id === selectedFriendId);
      if (friend) {
        list.push({ id: friend.id, label: friend.displayName });
      }
    } else {
      for (const f of data.friends) {
        if (!list.some((x) => x.id === f.id)) {
          list.push({ id: f.id, label: f.displayName });
        }
      }
    }
    // Someone who left since then still has a share of the expense being edited.
    for (const p of [...(editTarget?.splits ?? []), ...(editTarget?.payers ?? [])]) {
      const pid = p.participantId;
      if (editTarget?.groupId !== selectedGroupId || list.some((x) => x.id === pid)) continue;
      const former = data.formerMembers.find((m) => (m.userId ?? m.id) === pid || m.id === pid);
      list.push({ id: pid, label: former?.displayName ?? t(data.locale, 'unknownMember') });
    }
    return list;
  }, [
    tr,
    data.authEmail,
    data.currentUserId,
    data.currentUserName,
    data.formerMembers,
    data.friends,
    data.groupMembers,
    data.locale,
    editTarget,
    selectedFriendId,
    selectedGroupId,
  ]);

  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>(() => {
    if (editTarget) {
      return editTarget.splits.map((s) => s.participantId);
    }
    return availableParticipants.map((p) => p.id);
  });

  const effectiveSelectedIds = useMemo(() => {
    const validIds = new Set(availableParticipants.map((p) => p.id));
    const kept = selectedParticipantIds.filter((id) => validIds.has(id));
    if (kept.length > 0) return kept;
    return availableParticipants.map((p) => p.id);
  }, [availableParticipants, selectedParticipantIds]);

  const [payerId, setPayerId] = useState<string>(
    editTarget?.payers[0]?.participantId ?? data.currentUserId
  );

  // Per-participant split inputs
  const [splitTexts, setSplitTexts] = useState<SplitTexts>(() => ({
    exact: Object.fromEntries(
      (editTarget?.splits ?? []).map((s) => [s.participantId, formatMinorPlain(s.shareMinor, editTarget?.currency ?? currency, data.locale)])
    ),
    percent: {},
    shares: {},
    adjustment: {},
    // What each person had themselves, tax included.
    manual_itemized: {},
  }));

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleParticipant = (pid: string) => {
    setSelectedParticipantIds((prev) =>
      prev.includes(pid)
        ? prev.length > 1
          ? prev.filter((id) => id !== pid)
          : prev
        : [...prev, pid]
    );
  };

  const handleSelectGroup = (gid: string | null) => {
    setSelectedGroupId(gid);
    if (gid) setSelectedFriendId(null);
    const nextIds = [data.currentUserId];
    if (gid) {
      for (const m of data.groupMembers.filter((gm) => gm.groupId === gid)) {
        const pid = m.userId ?? m.id;
        if (!nextIds.includes(pid)) nextIds.push(pid);
      }
    }
    setSelectedParticipantIds(nextIds);
    if (!nextIds.includes(payerId)) setPayerId(data.currentUserId);
  };

  // The rate and item amounts were entered for the old currency.
  const handleSelectCurrency = (next: string) => {
    setShowCurrencies(false);
    if (next === currency) return;
    currencyRef.current = next;
    setCurrency(next);
    setRateText('');
    setRateNote(null);
    setSplitTexts((prev) => ({ ...prev, manual_itemized: {} }));
  };

  const handleSelectFriend = (fid: string | null) => {
    setSelectedFriendId(fid);
    if (fid) setSelectedGroupId(null);
    setSelectedParticipantIds(fid ? [data.currentUserId, fid] : [data.currentUserId]);
    if (payerId !== fid) setPayerId(data.currentUserId);
  };

  const nameOf = useCallback((pid: string) => availableParticipants.find((p) => p.id === pid)?.label ?? pid, [availableParticipants]);
  const splitComputation = useMemo(
    () => computeSplit({ amountText, currency, locale: data.locale, splitType, participantIds: effectiveSelectedIds, texts: splitTexts, nameOf }),
    [amountText, currency, data.locale, splitType, effectiveSelectedIds, splitTexts, nameOf]
  );

  const handleQuickAddFriend = async () => {
    if (!quickFriendName.trim()) return;
    setBusy(true);
    try {
      const friendId = await onQuickAddFriend(quickFriendName.trim());
      setQuickFriendName('');
      setSelectedGroupId(null);
      setSelectedFriendId(friendId);
      setSelectedParticipantIds([data.currentUserId, friendId]);
    } finally {
      setBusy(false);
    }
  };

  const [rateBusy, setRateBusy] = useState(false);
  const [rateNote, setRateNote] = useState<string | null>(null);
  const currencyRef = useRef(currency);
  const handleFetchRate = async () => {
    setRateBusy(true);
    setRateNote(null);
    const micros = await fetchRateMicros(currency, rateTarget);
    setRateBusy(false);
    if (currencyRef.current !== currency) return; // the answer is for a currency no longer selected
    if (micros === null) {
      setRateNote(tr('uiCouldNotGetARateCheck'));
      return;
    }
    setRateText(formatRateMicros(micros));
    setRateNote(tr('uiTodaySReferenceRate10', currency, formatRateMicros(micros), rateTarget));
  };

  const parsedRateMicros = currency === rateTarget ? DEFAULT_EXCHANGE_RATE_MICROS : parseRateToMicros(rateText);

  const convertedHomePreviewMinor = useMemo(() => {
    const parsedTotal = parseMajorToMinor(amountText, currency, data.locale);
    if (parsedTotal === null || parsedTotal <= 0 || parsedRateMicros === null) return null;
    return convertAmountMinor(parsedTotal, parsedRateMicros, currency, rateTarget);
  }, [amountText, currency, data.locale, parsedRateMicros, rateTarget]);

  const merchantSuggestion = useMemo(
    () => suggestForMerchant(description, data.merchantRules),
    [data.merchantRules, description]
  );

  const placeName =
    (selectedGroupId ? data.groups.find((g) => g.id === selectedGroupId)?.name : data.friends.find((f) => f.id === selectedFriendId)?.displayName) ?? null;
  const nobodyYet = data.groups.length === 0 && data.friends.length === 0;
  const eachLabel =
    splitType === 'equal' && !splitComputation.error && splitComputation.shares.length > 0
      ? t(data.locale, 'bentoEach').replace('{amount}', () => plainMoney(splitComputation.shares[0].shareMinor, currency).replace(/\.00$/, ''))
      : null;

  // Set once the expense is stored, so trying again after a later step failed cannot add it twice.
  const savedRef = useRef(false);
  const handleSave = async () => {
    const totalMinor = parseMajorToMinor(amountText, currency, data.locale);
    if (totalMinor === null || totalMinor <= 0) {
      setErrorMsg(tr('uiEnterAPositiveAmountFirst'));
      return;
    }
    if (!description.trim()) {
      setErrorMsg(tr('uiEnterADescription'));
      return;
    }
    if (parsedRateMicros === null) {
      setErrorMsg(tr('uiEnterTheExchangeRateHowMuch', currency, rateTarget));
      return;
    }
    if (splitComputation.error || splitComputation.shares.length === 0) {
      setErrorMsg(splitComputation.error ?? tr('uiCheckSplitAllocations'));
      return;
    }
    // The server only accepts people who are still in the group, so say it here instead of failing the upload later.
    if (selectedGroupId) {
      const active = new Set(data.groupMembers.filter((m) => m.groupId === selectedGroupId).flatMap((m) => [m.id, m.userId]));
      active.add(data.currentUserId);
      const left = [payerId, ...splitComputation.shares.map((s) => s.participantId)].find((pid) => !active.has(pid));
      if (left) {
        const name = availableParticipants.find((p) => p.id === left)?.label ?? t(data.locale, 'unknownMember');
        setErrorMsg(tr('ui0HasLeftThisGroupTake', name));
        return;
      }
    }

    setErrorMsg(null);
    setBusy(true);
    try {
      const nowMs = Date.now();
      const entry: LedgerEntry = {
        id: createUuidV4(),
        idempotencyKey: createUuidV4(),
        kind: editTarget ? 'EDIT' : 'EXPENSE',
        targetEntryId: editTarget ? editTarget.targetEntryId ?? editTarget.id : null,
        groupId: selectedGroupId,
        friendLinkId: selectedFriendId,
        createdBy: data.currentUserId,
        amountMinor: totalMinor,
        currency,
        exchangeRateMicros: parsedRateMicros,
        baseCurrency: rateTarget,
        recurringRuleId: editTarget?.recurringRuleId ?? null,
        splitType,
        // This screen picks one payer; several payers are kept while the total and payer are unchanged.
        payers:
          editTarget && editTarget.payers.length > 1 && totalMinor === editTarget.amountMinor && payerId === editTarget.payers[0].participantId
            ? editTarget.payers
            : [{ participantId: payerId, paidMinor: totalMinor }],
        splits: splitComputation.shares,
        description: description.trim(),
        category,
        version: editTarget ? editTarget.version + 1 : 1,
        createdAtMs: nowMs,
      };
      if (!savedRef.current) await onSaveExpense(entry, captureId);
      savedRef.current = true;
      if (!editTarget && recurrence !== 'one_time') {
        await onCreateRecurringRule({
          groupId: selectedGroupId,
          friendLinkId: selectedFriendId,
          description: description.trim(),
          amountMinor: totalMinor,
          currency,
          splitType,
          payerId,
          participantIds: effectiveSelectedIds,
          frequency: recurrence,
          nextDueMs: computeNextDueMs(nowMs, recurrence),
          anchorDay: new Date(nowMs).getUTCDate(),
          shares: splitType === 'equal' ? null : splitComputation.shares,
          exchangeRateMicros: parsedRateMicros,
          baseCurrency: rateTarget,
          active: true,
          createdBy: data.currentUserId,
          lastGeneratedMs: nowMs,
        });
      }
      onBack();
    } catch {
      setErrorMsg(savedRef.current ? tr('uiTheExpenseIsSavedButRepeating') : t(data.locale, 'saveFailedBody'));
    } finally {
      setBusy(false);
    }
  };

  const activeGroups = data.groups.filter((g) => !g.archivedAt);
  const recurrenceLabel = t(data.locale, RECURRENCE_OPTIONS.find((o) => o.id === recurrence)?.labelKey ?? 'recurringOneTime');
  const previewStatus = splitComputation.error
    ? parseMajorToMinor(amountText, currency, data.locale) === null
      ? tr('uiAwaitingAmount')
      : tr('uiCheckSplit')
    : tr('uiBalanced');

  const catMatch = useMemo(() => {
    for (const c of CATEGORIES) {
      const s = c.subs.find((x) => x.label === category);
      if (s) return { category: c, sub: s };
    }
    return categoryFromLabel(category, description);
  }, [category, description]);

  return (
    <View style={styles.root} testID="add-expense-screen">
      <ScreenHeader
        title={editTarget ? tr('uiEditExpense') : captureId ? tr('uiConfirmCapturedExpense') : tr('quickAddBtn')}
        subtitle={captureId ? tr('uiReviewAndConfirmBeforeSharing') : tr('uiAmountFirst6SplitModes')}
        onBack={onBack}
        right={
          <View style={[styles.headerPill, { borderColor: colors.primary, backgroundColor: colors.primaryContainer }]}>
            <Text {...compactText} style={[styles.pillText, { color: colors.primary }]}>{data.homeCurrency}</Text>
          </View>
        }
      />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <SlideIn index={0}>
        <Card style={styles.card}>
          <View style={styles.sectionHead}>
            <Text style={[styles.cardLabel, { color: colors.text }]}>{tr('uiTotalAmount')}</Text>
            <View style={styles.inlineRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('uiCurrency0', currency)}
                onPress={() => setShowCurrencies((v) => !v)}
                style={[styles.currencyPill, { backgroundColor: colors.primaryFill }]}
                testID="expense-currency-toggle"
              >
                <Text {...compactText} style={[styles.pillText, { color: colors.onPrimary }]}>{currency}</Text>
                <ChevronDown color={colors.onPrimary} size={16} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowCurrencies((v) => !v)}
                style={[styles.smallPill, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              >
                <Text {...compactText} style={[styles.smallPillText, { color: colors.text }]}>{tr('uiAll0', CURRENCIES.length)}</Text>
              </Pressable>
            </View>
          </View>
          {showCurrencies ? (
            <View style={styles.chipRow}>
              {CURRENCIES.map((c) => (
                <Pill
                  key={c}
                  label={c}
                  selected={currency === c}
                  testID={`expense-currency-${c}`}
                  onPress={() => handleSelectCurrency(c)}
                />
              ))}
            </View>
          ) : null}
          <AmountBox
            currency={currency}
            value={amountText}
            onChangeText={setAmountText}
            label={tr('uiTotalAmountV2')}
            style={styles.amountGap}
            testID="expense-amount-input"
          />
          {currency !== rateTarget ? (
            <View style={styles.splitInputs} testID="multi-currency-section">
              <Text style={[styles.label, { color: colors.textMuted }]}>
                {t(data.locale, 'multiCurrencyTitle')}
              </Text>
              <Input
                label={t(data.locale, 'exchangeRateLabel').replace('{from}', currency).replace('{to}', rateTarget)}
                value={rateText}
                onChangeText={setRateText}
                placeholder="1.10"
                keyboardType="decimal-pad"
                testID="expense-rate-input"
              />
              <Button
                label={rateBusy ? tr('uiGettingRate') : tr('uiGetTodaySRate')}
                variant="ghost"
                disabled={rateBusy}
                onPress={() => void handleFetchRate()}
                testID="expense-rate-fetch-btn"
              />
              <Text style={[styles.label, { color: colors.textMuted }]}>
                {rateNote ?? tr('uiSendsOnlyTheTwoCurrencyCodes')}
              </Text>
              {convertedHomePreviewMinor !== null ? (
                <ListItem
                  title={tr('uiConverted0', rateTarget)}
                  testID="converted-amount-preview"
                  right={<Amount amountMinor={convertedHomePreviewMinor} currency={rateTarget} />}
                />
              ) : null}
            </View>
          ) : null}
          <View style={[styles.descRow, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
          <CategoryOrb
            icon={catMatch.sub.icon}
            fill={categories[catMatch.category.key].fill}
            label={catMatch.sub.label}
            onPress={() => setPickerOpen(true)}
            testID="expense-category-orb"
          />
          <TextInput
            value={description}
            onChangeText={(text) => {
              setDescription(text);
              // Follows the text until the user picks a category by hand.
              if (catAuto) setCategory(detectCategory(text).sub.label);
            }}
            placeholder={tr('uiWhatWasThisForDinnerGroceries')}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={tr('uiDescription')}
            style={[styles.descInput, { color: colors.text }]}
            testID="expense-description-input"
          />
          </View>
          {merchantSuggestion ? (
            <View style={styles.chipRow}>
              <Pill
                label={`${t(data.locale, 'suggestedLabel')}: ${merchantSuggestion.suggestedCategory}`}
                selected={false}
                testID="expense-merchant-suggestion"
                onPress={() => {
                  if (merchantSuggestion.suggestedGroupId && !friendOnly) {
                    handleSelectGroup(merchantSuggestion.suggestedGroupId);
                  }
                }}
              />
            </View>
          ) : null}
        </Card>
        </SlideIn>

        <SlideIn index={1}>
        <View style={bento.grid} testID="expense-share-card">
          <BentoTile
            label={t(data.locale, selectedGroupId ? 'bentoGroup' : selectedFriendId ? 'bentoFriend' : 'bentoShareWith')}
            value={placeName ?? t(data.locale, 'bentoChoose')}
            muted={!placeName}
            onPress={friendOnly || nobodyYet ? undefined : () => togglePanel('place')}
            testID="expense-bento-place"
          />
          {nobodyYet ? (
            <View style={[styles.panel, bentoBox(colors)]}>
              <Input
                label={tr('uiQuickAddFriendToSplitWith')}
                value={quickFriendName}
                onChangeText={setQuickFriendName}
                placeholder={tr('uiEGSam')}
                testID="expense-quick-friend-input"
              />
              <Button
                label={tr('uiAddFriend')}
                variant="secondary"
                disabled={busy || !quickFriendName.trim()}
                testID="expense-quick-friend-btn"
                onPress={() => void handleQuickAddFriend()}
              />
            </View>
          ) : null}
          {panel === 'place' ? (
            <View style={[styles.panel, bentoBox(colors)]}>
              {activeGroups.length > 0 && data.friends.length > 0 ? (
                <View style={[styles.segment, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                  {(['groups', 'friends'] as const).map((key) => {
                    const active = shareTab === key;
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        onPress={() => setShareTab(key)}
                        style={[styles.segmentItem, active && { backgroundColor: colors.primaryFill }]}
                        testID={`expense-share-tab-${key}`}
                      >
                        <Text {...compactText} style={[styles.segmentText, { color: active ? colors.onPrimary : colors.textMuted }]}>
                          {key === 'groups' ? tr('navGroups') : tr('uiFriends11')}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              <View style={styles.chipRow}>
                {shareTab === 'groups' && activeGroups.length > 0
                  ? activeGroups.map((g, idx) => (
                      <Pill
                        key={g.id}
                        label={g.name}
                        selected={selectedGroupId === g.id}
                        testID={`expense-group-chip-${idx}`}
                        onPress={() => {
                          handleSelectGroup(selectedGroupId === g.id ? null : g.id);
                          closePanel();
                        }}
                      />
                    ))
                  : data.friends.map((f, idx) => (
                      <Pill
                        key={f.id}
                        label={f.displayName}
                        selected={selectedFriendId === f.id}
                        testID={`expense-friend-chip-${idx}`}
                        onPress={() => {
                          handleSelectFriend(selectedFriendId === f.id ? null : f.id);
                          closePanel();
                        }}
                      />
                    ))}
              </View>
            </View>
          ) : null}

          <View style={bento.row}>
            <BentoTile
              label={t(data.locale, 'bentoPaidBy')}
              value={payerId === data.currentUserId ? tr('uiYou') : availableParticipants.find((p) => p.id === payerId)?.label ?? t(data.locale, 'unknownMember')}
              dot
              onPress={() => togglePanel('payer')}
              testID="expense-bento-payer"
            />
            <BentoTile
              label={t(data.locale, 'bentoParticipants')}
              value={
                effectiveSelectedIds.length === availableParticipants.length
                  ? t(data.locale, 'bentoAllMembers').replace('{n}', String(availableParticipants.length))
                  : t(data.locale, 'bentoSomeMembers').replace('{n}', String(effectiveSelectedIds.length)).replace('{total}', String(availableParticipants.length))
              }
              chip={eachLabel}
              onPress={friendOnly ? undefined : () => togglePanel('people')}
              testID="expense-bento-people"
            />
          </View>
          {panel === 'payer' ? (
            <View style={[styles.panel, bentoBox(colors)]}>
              <View style={styles.chipRow}>
                {availableParticipants.map((p, idx) => (
                  <Pill
                    key={p.id}
                    label={p.label}
                    selected={payerId === p.id}
                    testID={`expense-payer-chip-${idx}`}
                    onPress={() => {
                      setPayerId(p.id);
                      closePanel();
                    }}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {panel === 'people' ? (
            <View style={[styles.panel, bentoBox(colors)]}>
              <View style={styles.chipRow}>
                {availableParticipants.map((p, idx) => {
                  const on = effectiveSelectedIds.includes(p.id);
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={p.label}
                      onPress={() => toggleParticipant(p.id)}
                      style={[
                        styles.checkChip,
                        { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primaryContainer : colors.surfaceMuted },
                      ]}
                      testID={`expense-participant-chip-${idx}`}
                    >
                      <Text {...compactText} style={[styles.checkChipText, { color: on ? colors.primary : colors.textMuted }]}>
                        {on ? '✓ ' : ''}
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
        </SlideIn>

        <SlideIn index={2}>
        <SplitModeCard
          splitType={splitType}
          onSplitType={setSplitType}
          participantIds={effectiveSelectedIds}
          nameOf={nameOf}
          currency={currency}
          texts={splitTexts}
          onText={(mode, pid, text) => setSplitTexts((prev) => ({ ...prev, [mode]: { ...prev[mode], [pid]: text } }))}
          result={splitComputation}
        />
        </SlideIn>

        {!editTarget ? (
          <Card style={styles.card} testID="recurring-schedule-card">
            <SectionHead title={t(data.locale, 'recurringTitle')} note={recurrenceLabel} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {RECURRENCE_OPTIONS.map((opt) => (
                <Pill
                  key={opt.id}
                  label={t(data.locale, opt.labelKey)}
                  selected={recurrence === opt.id}
                  testID={`recurring-freq-${opt.id}`}
                  onPress={() => setRecurrence(opt.id)}
                />
              ))}
            </ScrollView>
          </Card>
        ) : null}

        <Card style={styles.card} testID="split-preview-card">
          <SectionHead
            title={tr('uiSplitPreview')}
            note={previewStatus}
            noteTone={splitComputation.error ? colors.warning : colors.positive}
          />
          {splitComputation.error ? (
            <Text style={[styles.error, { color: colors.warning }]} testID="split-preview-error">
              {splitComputation.error}
            </Text>
          ) : (
            splitComputation.shares.map((s, idx) => (
              <ListItem
                key={s.participantId}
                title={nameOf(s.participantId)}
                testID={`split-preview-item-${idx}`}
                right={<Amount amountMinor={s.shareMinor} currency={currency} />}
              />
            ))
          )}
        </Card>

        {errorMsg ? (
          <Text style={[styles.error, { color: colors.negative }]} testID="expense-error-text">
            {errorMsg}
          </Text>
        ) : null}

        <Button
          label={editTarget ? tr('uiSaveRevision') : tr('uiSaveExpense')}
          disabled={busy}
          testID="save-expense-btn"
          onPress={() => void handleSave()}
        />
      </ScrollView>

      <CategorySheet
        visible={pickerOpen}
        onPick={(label) => {
          setCatAuto(false);
          setCategory(label);
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}
