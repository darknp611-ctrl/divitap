import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import {
  computeNextDueMs,
  convertAmountMinor,
  DEFAULT_EXCHANGE_RATE_MICROS,
  formatRateMicros,
  parseRateToMicros,
  splitAdjustment,
  splitEqual,
  splitExact,
  splitItemized,
  splitPercent,
  splitShares,
  suggestForMerchant,
  SUPPORTED_CURRENCIES,
  type LedgerEntry,
  type RecurrenceFrequency,
  type RecurringRule,
  type SplitShare,
  type SplitType,
} from '@divitap/core';
import { fetchRateMicros } from '../data/fxRates';
import { Amount, BottomSheet, Button, Card, Input, ListItem, tokens, useTheme } from '@divitap/ui';
import { CATEGORIES, categoryFromLabel, detectCategory } from '../data/categories';
import { CategoryOrb } from '../components/CategoryOrb';
import { AmountBox } from '../components/AmountBox';
import { bento, bentoBox, BentoTile } from '../components/BentoTile';
import { SlideIn } from '../components/SlideIn';
import { Icon } from '../components/Icon';
import { withAlpha } from '../utils/color';
import { ScreenHeader } from '../components/ScreenHeader';
import { t, type TranslationKey } from '../i18n';
import { useBackToClose } from '../utils/useBackToClose';
import type { AppDataSnapshot } from '../types/navigation';
import { plainMoney } from '../utils/money';
import { createUuidV4, formatMinorPlain, parseMajorToMinor } from '../utils/formatting';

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
const SPLIT_TYPES: ReadonlyArray<{ readonly id: SplitType; readonly label: string }> = [
  { id: 'equal', label: 'Equal' },
  { id: 'exact', label: 'Exact' },
  { id: 'percent', label: 'Percent' },
  { id: 'shares', label: 'Shares' },
  { id: 'adjustment', label: 'Adjust' },
  { id: 'manual_itemized', label: 'Itemized' },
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
      { id: data.currentUserId, label: data.authEmail ? `${data.currentUserName} (You)` : 'You' },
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
  const [exactTexts, setExactTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (editTarget?.splits ?? []).map((s) => [s.participantId, formatMinorPlain(s.shareMinor, editTarget?.currency ?? currency, data.locale)])
    )
  );
  const [percentTexts, setPercentTexts] = useState<Record<string, string>>({});
  const [shareTexts, setShareTexts] = useState<Record<string, string>>({});
  const [adjustTexts, setAdjustTexts] = useState<Record<string, string>>({});

  // Itemized: what each person had themselves, tax included
  const [itemTexts, setItemTexts] = useState<Record<string, string>>({});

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
    setItemTexts({});
  };

  const handleSelectFriend = (fid: string | null) => {
    setSelectedFriendId(fid);
    if (fid) setSelectedGroupId(null);
    setSelectedParticipantIds(fid ? [data.currentUserId, fid] : [data.currentUserId]);
    if (payerId !== fid) setPayerId(data.currentUserId);
  };

  const splitComputation = useMemo((): { shares: SplitShare[]; error: string | null; restMinor?: number } => {
    const parsedTotal = parseMajorToMinor(amountText, currency, data.locale);
    if (parsedTotal === null || parsedTotal <= 0) {
      return { shares: [], error: 'Enter a valid positive total amount.' };
    }
    if (effectiveSelectedIds.length === 0) {
      return { shares: [], error: 'Select at least one participant.' };
    }

    try {
      switch (splitType) {
        case 'equal':
          return { shares: splitEqual(parsedTotal, effectiveSelectedIds), error: null };
        case 'exact': {
          const allocs = effectiveSelectedIds.map((pid) => ({
            participantId: pid,
            amountMinor: parseMajorToMinor(exactTexts[pid] ?? '0', currency, data.locale) ?? -1,
          }));
          return { shares: splitExact(parsedTotal, allocs), error: null };
        }
        case 'percent': {
          const allocs = effectiveSelectedIds.map((pid) => ({
            participantId: pid,
            // Percent as basis points: two decimals whatever the currency, "50" -> 5000 = 50.00%
            basisPoints: parseMajorToMinor(percentTexts[pid] ?? '0', 'USD', data.locale) ?? -1,
          }));
          return { shares: splitPercent(parsedTotal, allocs), error: null };
        }
        case 'shares': {
          const allocs = effectiveSelectedIds.map((pid) => ({
            participantId: pid,
            weight: Number.parseInt(shareTexts[pid] ?? '1', 10),
          }));
          return { shares: splitShares(parsedTotal, allocs), error: null };
        }
        case 'adjustment': {
          const allocs = effectiveSelectedIds.map((pid) => {
            const raw = (adjustTexts[pid] ?? '0').trim();
            const isNeg = raw.startsWith('-');
            const absMinor = parseMajorToMinor(isNeg ? raw.slice(1) : raw, currency, data.locale);
            return {
              participantId: pid,
              adjustmentMinor: absMinor === null ? Number.NaN : isNeg ? -absMinor : absMinor,
            };
          });
          return { shares: splitAdjustment(parsedTotal, allocs), error: null };
        }
        case 'manual_itemized': {
          const items: Record<string, number> = {};
          for (const pid of effectiveSelectedIds) {
            const text = (itemTexts[pid] ?? '').trim();
            const minor = text === '' ? 0 : parseMajorToMinor(text, currency, data.locale);
            if (minor === null || minor < 0) {
              const name = availableParticipants.find((p) => p.id === pid)?.label ?? '';
              return { shares: [], error: `Check the amount for ${name}.` };
            }
            items[pid] = minor;
          }
          const itemsMinor = Object.values(items).reduce((sum, minor) => sum + minor, 0);
          if (itemsMinor > parsedTotal) {
            return {
              shares: [],
              error: `Items add up to ${formatMinorPlain(itemsMinor, currency)} ${currency}, which is ${formatMinorPlain(itemsMinor - parsedTotal, currency)} more than the total.`,
            };
          }
          return { shares: splitItemized(parsedTotal, effectiveSelectedIds, items), error: null, restMinor: parsedTotal - itemsMinor };
        }
      }
    } catch (err) {
      return {
        shares: [],
        error: err instanceof Error ? err.message : 'Invalid split values',
      };
    }
  }, [
    adjustTexts,
    amountText,
    availableParticipants,
    currency,
    data.locale,
    effectiveSelectedIds,
    exactTexts,
    itemTexts,
    percentTexts,
    shareTexts,
    splitType,
  ]);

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
      setRateNote('Could not get a rate. Check your connection or type one in.');
      return;
    }
    setRateText(formatRateMicros(micros));
    setRateNote(`Today's reference rate: 1 ${currency} = ${formatRateMicros(micros)} ${rateTarget}`);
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
      setErrorMsg('Enter a positive amount first.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Enter a description.');
      return;
    }
    if (parsedRateMicros === null) {
      setErrorMsg(`Enter the exchange rate: how much 1 ${currency} is in ${rateTarget} (e.g. 1.10).`);
      return;
    }
    if (splitComputation.error || splitComputation.shares.length === 0) {
      setErrorMsg(splitComputation.error ?? 'Check split allocations.');
      return;
    }
    // The server only accepts people who are still in the group, so say it here instead of failing the upload later.
    if (selectedGroupId) {
      const active = new Set(data.groupMembers.filter((m) => m.groupId === selectedGroupId).flatMap((m) => [m.id, m.userId]));
      active.add(data.currentUserId);
      const left = [payerId, ...splitComputation.shares.map((s) => s.participantId)].find((pid) => !active.has(pid));
      if (left) {
        const name = availableParticipants.find((p) => p.id === left)?.label ?? t(data.locale, 'unknownMember');
        setErrorMsg(`${name} has left this group. Take them out of this expense first, or leave it as it is.`);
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
      setErrorMsg(savedRef.current ? 'The expense is saved, but repeating it is not set up. Try again.' : t(data.locale, 'saveFailedBody'));
    } finally {
      setBusy(false);
    }
  };

  const nameById = new Map(availableParticipants.map((p) => [p.id, p.label]));
  const activeGroups = data.groups.filter((g) => !g.archivedAt);
  const recurrenceLabel = t(data.locale, RECURRENCE_OPTIONS.find((o) => o.id === recurrence)?.labelKey ?? 'recurringOneTime');
  const previewStatus = splitComputation.error
    ? parseMajorToMinor(amountText, currency, data.locale) === null
      ? 'Awaiting amount'
      : 'Check split'
    : 'Balanced';

  const SectionHead = ({ title, note, noteTone }: { title: string; note?: string; noteTone?: string }) => (
    <View style={styles.sectionHead}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {note ? <Text style={[styles.sectionNote, { color: noteTone ?? colors.primary }]}>{note}</Text> : null}
    </View>
  );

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
        title={editTarget ? 'Edit Expense' : captureId ? 'Confirm Captured Expense' : 'Add Expense'}
        subtitle={captureId ? 'Review and confirm before sharing' : 'Amount first • 6 split modes'}
        onBack={onBack}
        right={
          <View style={[styles.headerPill, { borderColor: colors.primary, backgroundColor: colors.primaryContainer }]}>
            <Text style={[styles.pillText, { color: colors.primary }]}>{data.homeCurrency}</Text>
          </View>
        }
      />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <SlideIn index={0}>
        <Card style={styles.card}>
          <View style={styles.sectionHead}>
            <Text style={[styles.cardLabel, { color: colors.text }]}>Total Amount</Text>
            <View style={styles.inlineRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Currency ${currency}`}
                onPress={() => setShowCurrencies((v) => !v)}
                style={[styles.currencyPill, { backgroundColor: colors.primaryFill }]}
                testID="expense-currency-toggle"
              >
                <Text style={[styles.pillText, { color: colors.onPrimary }]}>{currency}</Text>
                <ChevronDown color={colors.onPrimary} size={16} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowCurrencies((v) => !v)}
                style={[styles.smallPill, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              >
                <Text style={[styles.smallPillText, { color: colors.text }]}>All {CURRENCIES.length}</Text>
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
            label="Total amount"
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
                label={rateBusy ? 'Getting rate...' : "Get today's rate"}
                variant="ghost"
                disabled={rateBusy}
                onPress={() => void handleFetchRate()}
                testID="expense-rate-fetch-btn"
              />
              <Text style={[styles.label, { color: colors.textMuted }]}>
                {rateNote ?? 'Sends only the two currency codes to a public rates service.'}
              </Text>
              {convertedHomePreviewMinor !== null ? (
                <ListItem
                  title={`Converted (${rateTarget})`}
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
            placeholder="What was this for? (Dinner, groceries, ride...)"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Description"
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
                label="Quick Add Friend to Split With"
                value={quickFriendName}
                onChangeText={setQuickFriendName}
                placeholder="e.g. Sam"
                testID="expense-quick-friend-input"
              />
              <Button
                label="Add Friend"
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
                        <Text style={[styles.segmentText, { color: active ? colors.onPrimary : colors.textMuted }]}>
                          {key === 'groups' ? 'Groups' : 'Friends (1:1)'}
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
              value={payerId === data.currentUserId ? 'You' : availableParticipants.find((p) => p.id === payerId)?.label ?? t(data.locale, 'unknownMember')}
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
                      <Text style={[styles.checkChipText, { color: on ? colors.primary : colors.textMuted }]}>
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
        <Card style={styles.card}>
          <SectionHead title="Split Mode" note={SPLIT_NOTES[splitType]} />
          <View style={styles.grid}>
            {SPLIT_TYPES.map((st) => {
              const on = splitType === st.id;
              return (
                <Pressable
                  key={st.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setSplitType(st.id)}
                  style={[styles.gridCell, { backgroundColor: on ? colors.primaryFill : colors.surfaceMuted }]}
                  testID={`split-type-${st.id}`}
                >
                  <Text style={[styles.gridText, { color: on ? colors.onPrimary : colors.text }]}>{st.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {splitType === 'exact' ? (
            <View style={styles.splitInputs}>
              {effectiveSelectedIds.map((pid, idx) => (
                <Input
                  key={pid}
                  label={`${nameById.get(pid) ?? pid} Exact (${currency})`}
                  value={exactTexts[pid] ?? ''}
                  onChangeText={(val) => setExactTexts((prev) => ({ ...prev, [pid]: val }))}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  testID={`split-exact-input-${idx}`}
                />
              ))}
            </View>
          ) : null}

          {splitType === 'percent' ? (
            <View style={styles.splitInputs}>
              {effectiveSelectedIds.map((pid, idx) => (
                <Input
                  key={pid}
                  label={`${nameById.get(pid) ?? pid} Percent (%)`}
                  value={percentTexts[pid] ?? ''}
                  onChangeText={(val) => setPercentTexts((prev) => ({ ...prev, [pid]: val }))}
                  placeholder="50.00"
                  keyboardType="decimal-pad"
                  testID={`split-percent-input-${idx}`}
                />
              ))}
            </View>
          ) : null}

          {splitType === 'shares' ? (
            <View style={styles.splitInputs}>
              {effectiveSelectedIds.map((pid, idx) => (
                <Input
                  key={pid}
                  label={`${nameById.get(pid) ?? pid} Shares`}
                  value={shareTexts[pid] ?? '1'}
                  onChangeText={(val) => setShareTexts((prev) => ({ ...prev, [pid]: val }))}
                  placeholder="1"
                  keyboardType="number-pad"
                  testID={`split-shares-input-${idx}`}
                />
              ))}
            </View>
          ) : null}

          {splitType === 'adjustment' ? (
            <View style={styles.splitInputs}>
              {effectiveSelectedIds.map((pid, idx) => (
                <Input
                  key={pid}
                  label={`${nameById.get(pid) ?? pid} Adjustment (+/- ${currency})`}
                  value={adjustTexts[pid] ?? '0'}
                  onChangeText={(val) => setAdjustTexts((prev) => ({ ...prev, [pid]: val }))}
                  placeholder="0.00 or -2.00"
                  keyboardType="numbers-and-punctuation"
                  testID={`split-adjustment-input-${idx}`}
                />
              ))}
            </View>
          ) : null}

          {splitType === 'manual_itemized' ? (
            <View style={styles.splitInputs}>
              <Text style={[styles.label, { color: colors.textMuted }]}>
                Enter what each person had, tax included. Everyone shares the rest equally.
              </Text>
              {effectiveSelectedIds.map((pid, idx) => (
                <Input
                  key={pid}
                  label={`${nameById.get(pid) ?? pid} had (${currency})`}
                  value={itemTexts[pid] ?? ''}
                  onChangeText={(val) => setItemTexts((prev) => ({ ...prev, [pid]: val }))}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  testID={`split-itemized-input-${idx}`}
                />
              ))}
              {splitComputation.restMinor !== undefined ? (
                <ListItem
                  title="Left to share equally"
                  subtitle={`Between ${effectiveSelectedIds.length} ${effectiveSelectedIds.length === 1 ? 'person' : 'people'}`}
                  testID="itemized-remainder"
                  right={<Amount amountMinor={splitComputation.restMinor} currency={currency} />}
                />
              ) : splitComputation.error ? (
                <Text style={[styles.error, { color: colors.warning }]} testID="itemized-error" accessibilityLiveRegion="polite">
                  {splitComputation.error}
                </Text>
              ) : null}
            </View>
          ) : null}
        </Card>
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
            title="Split Preview"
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
                title={nameById.get(s.participantId) ?? s.participantId}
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
          label={editTarget ? 'Save Revision' : 'Save Expense'}
          disabled={busy}
          testID="save-expense-btn"
          onPress={() => void handleSave()}
        />
      </ScrollView>

      <BottomSheet visible={pickerOpen} title="Select Category" onClose={() => setPickerOpen(false)} hideDone testID="expense-category-sheet">
        <ScrollView style={{ maxHeight: 420 }}>
          {CATEGORIES.map((c) => {
            const tone = categories[c.key];
            return (
              <View key={c.key} style={{ marginBottom: tokens.spacing.md }}>
                <Text style={[styles.subHead, { color: tone.fill }]}>{c.label}</Text>
                <View style={styles.chipRow}>
                  {c.subs.map((sc) => (
                    <Pressable
                      key={sc.key}
                      accessibilityRole="button"
                      accessibilityLabel={sc.label}
                      onPress={() => {
                        setCatAuto(false);
                        setCategory(sc.label);
                        setPickerOpen(false);
                      }}
                      style={[styles.pill, { backgroundColor: withAlpha(tone.fill, 0.18), borderColor: tone.fill }]}
                      testID={`expense-category-pick-${sc.key}`}
                    >
                      <Icon name={sc.icon} size={16} color={tone.fill} />
                      <Text style={[styles.pillLabel, { color: tone.fill }]}>{sc.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}


/** Compact selectable pill used across this screen (the shared Chip is 48 tall). */
function Pill({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const fg = selected ? colors.onPrimary : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={[
        styles.pill,
        selected
          ? { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill }
          : { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.pillLabel, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const SPLIT_NOTES: Record<SplitType, string> = {
  equal: 'Divided equally',
  exact: 'Exact amounts',
  percent: 'By percentage',
  shares: 'By shares',
  adjustment: 'Equal plus adjustments',
  manual_itemized: 'Own items, rest shared equally',
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.xs,
    paddingBottom: tokens.spacing.xl,
    gap: tokens.spacing.sm + tokens.spacing.xs,
  },
  card: {
    padding: tokens.spacing.md,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs + 2,
    minHeight: 34,
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
  },
  pillLabel: {
    fontSize: tokens.typography.sizes.body - 1,
    fontWeight: tokens.typography.weights.semibold,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
    marginBottom: tokens.spacing.sm,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  sectionNote: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  cardLabel: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
    marginBottom: tokens.spacing.xs,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  headerPill: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.xs,
  },
  pillText: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  currencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md,
    minHeight: 36,
  },
  smallPill: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm,
    minHeight: 36,
    justifyContent: 'center',
  },
  smallPillText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  descRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: tokens.radius.md, padding: 6, marginTop: tokens.spacing.sm },
  descInput: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: tokens.spacing.xs,
    fontSize: tokens.typography.sizes.body,
  },
  amountGap: { marginTop: tokens.spacing.sm },
  panel: { padding: tokens.spacing.md, gap: tokens.spacing.sm },
  subHead: { fontSize: tokens.typography.sizes.body, fontWeight: tokens.typography.weights.medium },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  segment: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    padding: 2,
  },
  segmentItem: {
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.pill,
  },
  segmentText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  checkChip: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md,
    minHeight: 34,
    justifyContent: 'center',
  },
  checkChipText: {
    fontSize: tokens.typography.sizes.body - 1,
    fontWeight: tokens.typography.weights.bold,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  gridCell: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 40,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridText: {
    fontSize: tokens.typography.sizes.body - 1,
    fontWeight: tokens.typography.weights.bold,
  },
  splitInputs: {
    marginTop: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  error: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
});
