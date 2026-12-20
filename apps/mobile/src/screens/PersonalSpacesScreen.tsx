import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Wallet } from 'lucide-react-native';
import {
  buildMonthCloseSummary,
  computeBudgetProgress,
  computeMonthCashflow,
  debtBalance,
  routeCapture,
  suggestCategory,
  suggestForMerchant,
  type BudgetRule,
  type CaptureRecord,
  type DebtPaymentInput,
  type SpaceKind,
} from '@divitap/core';
import {
  Amount,
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  ListItem,
  Toggle,
  tokens,
  type,
  useTheme,
} from '@divitap/ui';
import type { PersonalEntryRecord } from '../data/localDb';
import { t } from '../i18n';
import { Icon } from '../components/Icon';
import { withAlpha } from '../utils/color';
import { categoryShares } from '../utils/categoryShares';
import { BudgetBar } from '../components/personal/BudgetBar';
import { CashflowCard } from '../components/personal/CashflowCard';
import { DebtAccountCard } from '../components/personal/DebtAccountCard';
import { CaptureRoutingCard } from '../components/personal/CaptureRoutingCard';
import { categoryTone, dayHeading, groupByDay, trailingMonthKeys } from '../utils/personalView';
import type { AppDataSnapshot } from '../types/navigation';
import {
  computeUserSharedShareForMonth,
  createUuidV4,
  currentMonthKey,
  parseMajorToMinor,
} from '../utils/formatting';

export interface PersonalSpacesScreenProps {
  data: AppDataSnapshot;
  onAddPersonalEntry: (entry: PersonalEntryRecord) => Promise<void>;
  onCreateSpace: (name: string, currency: string, kind: SpaceKind) => Promise<void>;
  onRouteCapture: (captureId: string, spaceId: string, entry: PersonalEntryRecord) => Promise<void>;
  onUpdateReimbursement: (
    entryId: string,
    status: PersonalEntryRecord['reimbursementStatus']
  ) => Promise<void>;
  onSaveBudget: (budget: Omit<BudgetRule, 'id'> & { id?: string }) => Promise<void>;
  onLearnMerchantRule: (merchant: string, category: string) => Promise<void>;
  onOpenInsights: () => void;
}

type PersonalTab = 'entries' | 'budgets' | 'carry' | 'space';
const TABS: ReadonlyArray<{ id: PersonalTab; label: string }> = [
  { id: 'entries', label: 'Entries' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'carry', label: 'Carry-Forward' },
  { id: 'space', label: 'New Space' },
];

const CATEGORIES = [
  'General',
  'Food',
  'Groceries',
  'Dining',
  'Transport',
  'Utilities',
  'Rent',
  'Shopping',
  'Health',
  'Subscriptions',
  'Entertainment',
  'Work',
] as const;
const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Gift', 'Refund', 'Other income'] as const;
const BUDGET_CATEGORIES = ['ALL', ...CATEGORIES] as const;

export function PersonalSpacesScreen({
  data,
  onAddPersonalEntry,
  onCreateSpace,
  onRouteCapture,
  onUpdateReimbursement,
  onSaveBudget,
  onLearnMerchantRule,
  onOpenInsights,
}: PersonalSpacesScreenProps) {
  const { colors, categories } = useTheme();
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(
    data.personalSpaces[0]?.id ?? null
  );
  const activeSpace =
    data.personalSpaces.find((s) => s.id === selectedSpaceId) ?? data.personalSpaces[0] ?? null;

  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const stepMonth = (delta: number) => {
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonthKey(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [entryKind, setEntryKind] = useState<'expense' | 'income'>('expense');
  const [category, setCategory] = useState<string>('General');
  const chooseKind = (k: 'expense' | 'income') => {
    setEntryKind(k);
    setCategory(k === 'income' ? 'Salary' : 'General');
    if (k === 'income') setIsReimbursable(false);
  };
  const [isReimbursable, setIsReimbursable] = useState(false);
  const [budgetCategory, setBudgetCategory] = useState<string>('ALL');
  const [budgetLimitText, setBudgetLimitText] = useState('');
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceCurrency, setNewSpaceCurrency] = useState(data.homeCurrency);
  const [newSpaceKind, setNewSpaceKind] = useState<SpaceKind>('standard');
  const [tab, setTab] = useState<PersonalTab>('entries');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const spaceCurrency = activeSpace?.currency ?? data.homeCurrency;

  const spaceEntries = useMemo(
    () =>
      data.personalEntries.filter(
        (e) => (!activeSpace || e.spaceId === activeSpace.id) && e.monthKey === monthKey
      ),
    [activeSpace, data.personalEntries, monthKey]
  );

  const sharedShareMinor = useMemo(
    () =>
      computeUserSharedShareForMonth(
        data.ledgerEntries,
        data.currentUserId,
        monthKey,
        spaceCurrency
      ),
    [data.currentUserId, data.ledgerEntries, monthKey, spaceCurrency]
  );

  const monthSummary = useMemo(
    () =>
      activeSpace
        ? buildMonthCloseSummary(
            data.personalEntries,
            sharedShareMinor,
            monthKey,
            activeSpace.id,
            spaceCurrency
          )
        : null,
    [activeSpace, data.personalEntries, monthKey, sharedShareMinor, spaceCurrency]
  );

  const cashflow = useMemo(
    () => computeMonthCashflow(data.personalEntries, monthKey, activeSpace?.id ?? '', spaceCurrency),
    [activeSpace, data.personalEntries, monthKey, spaceCurrency]
  );
  const trend = useMemo(
    () =>
      trailingMonthKeys(monthKey, 3).map((k) =>
        computeMonthCashflow(data.personalEntries, k, activeSpace?.id ?? '', spaceCurrency)
      ),
    [activeSpace, data.personalEntries, monthKey, spaceCurrency]
  );
  const isDebt = activeSpace?.kind === 'debt';
  const debt = useMemo(
    () => (isDebt && activeSpace ? debtBalance(data.personalEntries.filter((e) => e.spaceId === activeSpace.id), monthKey, spaceCurrency) : null),
    [activeSpace, data.personalEntries, isDebt, monthKey, spaceCurrency]
  );
  const routable = useMemo(() => {
    const done = new Set(data.routedCaptureIds);
    return data.captures.filter((c) => c.decision === 'PERSONAL' && !done.has(c.id));
  }, [data.captures, data.routedCaptureIds]);
  const recent = useMemo(
    () =>
      data.personalEntries
        .filter((e) => activeSpace && e.spaceId === activeSpace.id && !e.isMonthClosing)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 5),
    [activeSpace, data.personalEntries]
  );
  const handlePay = async (payment: DebtPaymentInput) => {
    if (!activeSpace) return;
    await onAddPersonalEntry({
      id: createUuidV4(),
      idempotencyKey: createUuidV4(),
      spaceId: activeSpace.id,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      category: payment.category,
      merchant: 'Payment',
      monthKey,
      isReimbursable: false,
      reimbursementStatus: 'none',
      isMonthClosing: false,
      createdAtMs: Date.now(),
      kind: payment.kind,
    });
  };
  const handleRoute = async (capture: CaptureRecord, spaceId: string) => {
    const entry = routeCapture({ ...capture, profileId: null }, spaceId);
    await onRouteCapture(capture.id, spaceId, entry);
  };
  const [showAll, setShowAll] = useState(false);
  const ENTRY_LIMIT = 12;
  const realEntries = useMemo(() => spaceEntries.filter((e) => !e.isMonthClosing), [spaceEntries]);
  const dayGroups = useMemo(
    () => groupByDay(showAll ? realEntries : [...realEntries].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, ENTRY_LIMIT)),
    [realEntries, showAll]
  );
  const closingEntries = useMemo(() => spaceEntries.filter((e) => e.isMonthClosing), [spaceEntries]);

  const budgetProgressList = useMemo(
    () =>
      activeSpace
        ? computeBudgetProgress(
            data.budgets,
            data.personalEntries,
            monthKey,
            activeSpace.id,
            spaceCurrency
          )
        : [],
    [activeSpace, data.budgets, data.personalEntries, monthKey, spaceCurrency]
  );

  const merchantSuggestion = useMemo(
    () => suggestForMerchant(merchant, data.merchantRules),
    [data.merchantRules, merchant]
  );

  const shares = useMemo(
    () => categoryShares(spaceEntries.filter((e) => e.kind !== 'income')),
    [spaceEntries]
  );
  const shareColor = (name: string): string =>
    name.startsWith('Other (')
      ? colors.textMuted
      : categoryTone(name, categories, { mint: colors.mint, indigo: colors.chartSecondary, coral: colors.owe });
  const legendRows = useMemo(() => {
    if (shares.length <= 6) return shares;
    const top = shares.slice(0, 5);
    const rest = shares.slice(5);
    return [
      ...top,
      {
        category: `Other (${rest.length})`,
        amountMinor: rest.reduce((a, r) => a + r.amountMinor, 0),
        percent: rest.reduce((a, r) => a + r.percent, 0),
      },
    ];
  }, [shares]);
  const combinedMonthTotalMinor = monthSummary?.combinedTotalMinor ?? sharedShareMinor;
  const carryForwardCount = monthSummary?.carryForwardItems.length ?? 0;

  const handleAddEntry = async () => {
    if (!activeSpace) return;
    const amountMinor = parseMajorToMinor(amountText, spaceCurrency, data.locale);
    if (amountMinor === null || amountMinor <= 0) {
      setErrorMsg('Enter a positive amount (e.g. 18.50).');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const entry: PersonalEntryRecord = {
        id: createUuidV4(),
        idempotencyKey: createUuidV4(),
        spaceId: activeSpace.id,
        amountMinor,
        currency: spaceCurrency,
        category,
        merchant: merchant.trim() || category,
        monthKey,
        isReimbursable: entryKind === 'expense' && isReimbursable,
        reimbursementStatus: entryKind === 'expense' && isReimbursable ? 'awaiting_payment' : 'none',
        isMonthClosing: false,
        createdAtMs: Date.now(),
        kind: entryKind,
      };
      await onAddPersonalEntry(entry);
      if (merchant.trim() && entryKind === 'expense') {
        await onLearnMerchantRule(merchant.trim(), category);
      }
      setAmountText('');
      setMerchant('');
      setIsReimbursable(false);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBudget = async () => {
    if (!activeSpace) return;
    const limitMinor = parseMajorToMinor(budgetLimitText, spaceCurrency, data.locale);
    if (limitMinor === null || limitMinor <= 0) {
      setErrorMsg('Enter a positive budget limit (e.g. 200.00).');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const existing = data.budgets.find(
        (b) =>
          b.spaceId === activeSpace.id &&
          b.category.toUpperCase() === budgetCategory.toUpperCase()
      );
      await onSaveBudget({
        id: existing?.id,
        spaceId: activeSpace.id,
        category: budgetCategory,
        limitMinor,
        currency: spaceCurrency,
        monthKey,
      });
      setBudgetLimitText('');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseMonth = async () => {
    if (!activeSpace) return;
    setBusy(true);
    try {
      const closingEntry: PersonalEntryRecord = {
        id: createUuidV4(),
        idempotencyKey: createUuidV4(),
        spaceId: activeSpace.id,
        amountMinor: combinedMonthTotalMinor,
        currency: spaceCurrency,
        category: 'Month Closing',
        merchant: `Closed ${monthKey} (${carryForwardCount} awaiting reimbursement)`,
        monthKey,
        isReimbursable: false,
        reimbursementStatus: 'none',
        isMonthClosing: true,
        createdAtMs: Date.now(),
      };
      await onAddPersonalEntry(closingEntry);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSpace = async () => {
    if (!newSpaceName.trim()) return;
    setBusy(true);
    try {
      await onCreateSpace(newSpaceName.trim(), newSpaceCurrency.trim().toUpperCase() || data.homeCurrency, newSpaceKind);
      setNewSpaceName('');
      setNewSpaceKind('standard');
    } finally {
      setBusy(false);
    }
  };

  const C = 2 * Math.PI * 78;
  let offset = 0;
  const arcs = shares.map((sh) => {
    const len = (sh.percent / 100) * C;
    const arc = { name: sh.category, dash: Math.max(len - 4, 1), offset: -offset, color: shareColor(sh.category) };
    offset += len;
    return arc;
  });

  return (
    <ScrollView contentContainerStyle={styles.container} testID="personal-spaces-screen">
      <View style={styles.headRow}>
        <Text style={[type.headlineLg, { color: colors.text }]}>{t(data.locale, 'navPersonal')}</Text>
        <View
          style={[styles.monthPill, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
          testID="personal-month-badge"
        >
          <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => stepMonth(-1)} testID="personal-month-prev-btn" hitSlop={8}>
            <Icon name="chevron-left" size={18} color={colors.primary} />
          </Pressable>
          <Text style={[type.monoSm, { color: colors.text }]}>{monthKey}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => stepMonth(1)} testID="personal-month-next-btn" hitSlop={8}>
            <Icon name="chevron-right" size={18} color={colors.primary} />
          </Pressable>
        </View>
      </View>

      <View style={styles.spaceRow}>
        <View style={[styles.segment, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}>
          {data.personalSpaces.map((sp, idx) => {
            const on = activeSpace?.id === sp.id;
            return (
              <Pressable
                key={sp.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setSelectedSpaceId(sp.id)}
                style={[styles.segmentItem, on && { backgroundColor: colors.primaryFill }]}
                testID={`personal-space-chip-${idx}`}
              >
                <Text style={[type.labelSm, { color: on ? colors.onPrimary : colors.textMuted }]} numberOfLines={1}>
                  {`${sp.name} (${sp.currency})`}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add new private space"
          onPress={() => setTab('space')}
          style={[styles.plusBtn, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
          testID="personal-quick-new-space-btn"
        >
          <Icon name="add" size={20} color={colors.text} />
        </Pressable>
      </View>

      {debt ? <DebtAccountCard balance={debt} locale={data.locale} onPay={handlePay} /> : null}
      <CaptureRoutingCard captures={routable} spaces={data.personalSpaces} onConfirm={handleRoute} />
      <CashflowCard month={cashflow} trend={trend} currency={spaceCurrency} />

      <View
        style={[styles.hero, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
        testID="personal-monthly-summary-card"
      >
        <View style={styles.headRow}>
          <Text style={[type.labelLg, { color: colors.textMuted }]}>Where it went ({monthKey})</Text>
          <View style={[styles.tagPill, { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}>
            <Text style={[type.monoSm, { color: colors.primary }]}>BY CATEGORY</Text>
          </View>
        </View>
        <View style={styles.donutWrap} testID="personal-donut">
          <Svg width={208} height={208} viewBox="0 0 200 200" accessibilityLabel={`Spending by category: ${shares.map((x) => `${x.category} ${x.percent}%`).join(', ') || 'none yet'}`}>
            <Circle cx={100} cy={100} r={78} fill="none" stroke={colors.surfaceHigh} strokeWidth={20} />
            {arcs.map((a) => (
              <Circle
                key={a.name}
                cx={100}
                cy={100}
                r={78}
                fill="none"
                stroke={a.color}
                strokeWidth={20}
                strokeDasharray={`${a.dash} ${C}`}
                strokeDashoffset={a.offset}
                rotation={-90}
                originX={100}
                originY={100}
              />
            ))}
          </Svg>
          <View style={styles.donutCenter} pointerEvents="none" testID="personal-combined-total-row">
            <Amount
              amountMinor={combinedMonthTotalMinor}
              currency={spaceCurrency}
              size="subtitle"
              smallCurrency
              testID="personal-combined-total-amount"
            />
            <Text style={[type.labelSm, styles.donutLabel, { color: colors.textMuted }]}>Combined Personal Total</Text>
          </View>
        </View>
        {legendRows.length > 0 ? (
          <View style={[styles.legend, { borderTopColor: colors.border }]}>
            {legendRows.map((sh, idx) => (
              <View key={sh.category} style={styles.legendRow} testID={`personal-legend-${idx}`}>
                <View style={styles.legendName}>
                  <View style={[styles.dot, { backgroundColor: shareColor(sh.category) }]} />
                  <Text style={[type.bodySm, { color: colors.text }]}>{sh.category}</Text>
                </View>
                <View style={styles.legendName}>
                  <Amount amountMinor={sh.amountMinor} currency={spaceCurrency} size="body" />
                  <Text style={[type.monoSm, { color: shareColor(sh.category) }]}>{`${sh.percent}%`}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
        <Text style={[type.bodySm, { color: colors.textMuted }]}>
          {`${carryForwardCount} uncleared reimbursable items`}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenInsights}
          style={[styles.reportsBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          testID="personal-open-insights-btn"
        >
          <Icon name="bar-chart" size={18} color={colors.primary} />
          <Text style={[type.labelLg, { color: colors.text }]}>{t(data.locale, 'openInsightsBtn')}</Text>
        </Pressable>
      </View>

      <View style={[styles.segment, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}>
        {TABS.map(({ id, label }) => {
          const on = tab === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setTab(id)}
              style={[styles.segmentItem, on && { backgroundColor: colors.primaryFill }]}
              testID={`personal-tab-${id}`}
            >
              <Text style={[type.labelSm, { color: on ? colors.onPrimary : colors.textMuted }]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'entries' ? (
        <>
      <Card testID="add-personal-entry-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          {entryKind === 'income' ? 'Add Income' : 'Add Personal Expense'}
        </Text>
        <View style={[styles.segment, styles.kindSegment, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {(['expense', 'income'] as const).map((k) => {
            const on = entryKind === k;
            return (
              <Pressable
                key={k}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => chooseKind(k)}
                style={[styles.segmentItem, on && { backgroundColor: k === 'income' ? colors.owed : colors.primaryFill }]}
                testID={`personal-kind-${k}`}
              >
                <Text style={[type.labelLg, { color: on ? (k === 'income' ? colors.onOwed : colors.onPrimary) : colors.textMuted }]}>
                  {k === 'income' ? 'Income' : 'Expense'}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Input
          label={`Amount (${spaceCurrency})`}
          value={amountText}
          onChangeText={setAmountText}
          placeholder="0.00"
          keyboardType="decimal-pad"
          testID="personal-amount-input"
        />
        <Input
          label="Merchant or Note"
          value={merchant}
          onChangeText={setMerchant}
          placeholder={entryKind === 'income' ? 'Employer, client, refund...' : 'Coffee, transit, groceries...'}
          testID="personal-merchant-input"
        />
        {entryKind === 'expense' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Auto-detect category"
            onPress={() => setCategory(suggestCategory(merchant))}
            style={[styles.autoBtn, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
            testID="personal-auto-category-btn"
          >
            <Icon name="auto-awesome" size={18} color={colors.primary} />
            <Text style={[type.labelSm, { color: colors.text }]}>{`Auto: ${suggestCategory(merchant)}`}</Text>
          </Pressable>
        ) : null}
        {merchantSuggestion && entryKind === 'expense' ? (
          <View style={styles.chipRow}>
            <Chip
              label={`${t(data.locale, 'suggestedLabel')}: ${merchantSuggestion.suggestedCategory}`}
              selected={category === merchantSuggestion.suggestedCategory}
              testID="personal-merchant-suggestion"
              onPress={() => setCategory(merchantSuggestion.suggestedCategory)}
            />
          </View>
        ) : null}
        <Text style={[styles.label, { color: colors.textMuted }]}>Category</Text>
        <View style={styles.chipRow}>
          {(entryKind === 'income' ? INCOME_CATEGORIES : CATEGORIES).map((c) => (
            <Chip
              key={c}
              label={c}
              selected={category === c}
              testID={`personal-category-${c}`}
              onPress={() => setCategory(c)}
            />
          ))}
        </View>
        <View style={styles.spacer} />
        {entryKind === 'expense' ? (
          <Toggle
            label="Reimbursable (carries forward if uncleared)"
            value={isReimbursable}
            testID="personal-reimbursable-toggle"
            onValueChange={setIsReimbursable}
          />
        ) : null}
        {errorMsg ? (
          <Text style={[styles.error, { color: colors.negative }]}>{errorMsg}</Text>
        ) : null}
        <View style={styles.spacer} />
        <Button
          label={entryKind === 'income' ? 'Add Income' : 'Add Personal Expense'}
          disabled={busy || !activeSpace}
          icon={<Wallet color={colors.onPrimary} size={18} />}
          testID="personal-add-btn"
          onPress={() => void handleAddEntry()}
        />
      </Card>

      <Card testID="personal-recent-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Recent activities</Text>
        {recent.length === 0 ? (
          <Text style={[type.bodyMd, { color: colors.textMuted }]}>Nothing yet in this profile.</Text>
        ) : (
          recent.map((item, idx) => (
            <ListItem
              key={item.id}
              title={item.merchant}
              subtitle={`${item.category} • ${item.monthKey}`}
              testID={`personal-recent-item-${idx}`}
              right={
                <Amount
                  amountMinor={item.amountMinor}
                  currency={item.currency}
                  direction={item.kind === 'income' ? 'owed' : 'neutral'}
                  label=""
                />
              }
            />
          ))
        )}
      </Card>

      <Card testID="personal-entries-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Entries ({monthKey})</Text>
        {spaceEntries.length === 0 ? (
          <EmptyState
            title="No personal entries this month"
            description="Personal expenses and confirmed personal captures appear privately here."
            testID="personal-empty-state"
          />
        ) : (
          <>
            {dayGroups.map((g) => (
              <View key={g.dayKey} style={styles.dayBlock}>
                <Text style={[type.monoSm, styles.dayHeading, { color: colors.textMuted }]}>{dayHeading(g.dayKey)}</Text>
                {g.items.map((item) => {
                  const idx = spaceEntries.indexOf(item);
                  const isIncome = item.kind === 'income';
                  return (
                    <ListItem
                      key={item.id}
                      title={item.merchant}
                      subtitle={`${item.category}${item.isReimbursable ? ` • ${item.reimbursementStatus === 'awaiting_payment' ? 'Awaiting reimbursement' : 'Reimbursed'}` : ''}`}
                      testID={`personal-entry-item-${idx}`}
                      left={
                        <View style={[styles.catDot, { backgroundColor: withAlpha(shareColor(item.category), 0.22) }]}>
                          <View style={[styles.catDotInner, { backgroundColor: isIncome ? colors.owed : shareColor(item.category) }]} />
                        </View>
                      }
                      right={
                        <Amount
                          amountMinor={item.amountMinor}
                          currency={item.currency}
                          direction={isIncome ? 'owed' : 'neutral'}
                          label=""
                        />
                      }
                      onPress={
                        item.isReimbursable
                          ? () =>
                              void onUpdateReimbursement(
                                item.id,
                                item.reimbursementStatus === 'awaiting_payment' ? 'reimbursed' : 'awaiting_payment'
                              )
                          : undefined
                      }
                    />
                  );
                })}
              </View>
            ))}
            {realEntries.length > ENTRY_LIMIT ? (
              <Button
                label={showAll ? 'Show fewer' : `Show all ${realEntries.length} entries`}
                variant="ghost"
                testID="personal-show-all-btn"
                onPress={() => setShowAll((v) => !v)}
              />
            ) : null}
            {closingEntries.map((item) => (
              <ListItem
                key={item.id}
                title={item.merchant}
                subtitle={`${item.category} • CLOSING RECORD`}
                testID={`personal-entry-item-${spaceEntries.indexOf(item)}`}
                right={<Amount amountMinor={item.amountMinor} currency={item.currency} />}
              />
            ))}
          </>
        )}
        <View style={styles.spacer} />
        <Button
          label={t(data.locale, 'closeMonthBtn')}
          variant="secondary"
          disabled={busy || !activeSpace}
          testID="personal-close-month-btn"
          onPress={() => void handleCloseMonth()}
        />
      </Card>

        </>
      ) : null}

      {tab === 'budgets' ? (
        <>
      <Card testID="personal-budgets-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          {t(data.locale, 'budgetsTitle')} ({monthKey})
        </Text>
        <View style={styles.chipRow}>
          {BUDGET_CATEGORIES.map((c) => (
            <Chip
              key={c}
              label={c}
              selected={budgetCategory === c}
              testID={`budget-category-${c}`}
              onPress={() => setBudgetCategory(c)}
            />
          ))}
        </View>
        <View style={styles.spacer} />
        <Input
          label={`Limit (${spaceCurrency})`}
          value={budgetLimitText}
          onChangeText={setBudgetLimitText}
          placeholder="200.00"
          keyboardType="decimal-pad"
          testID="budget-limit-input"
        />
        <Button
          label={t(data.locale, 'addBudgetBtn')}
          variant="secondary"
          disabled={busy || !activeSpace}
          testID="budget-save-btn"
          onPress={() => void handleSaveBudget()}
        />
        {budgetProgressList.length > 0 ? (
          <View style={styles.spacer} />
        ) : null}
        {budgetProgressList.map((bp, idx) => (
          <BudgetBar
            key={bp.budgetId}
            progress={bp}
            overLabel={t(data.locale, 'overBudgetBadge')}
            testID={`budget-item-${idx}`}
            badgeTestID={`budget-over-badge-${idx}`}
          />
        ))}
      </Card>

        </>
      ) : null}

      {tab === 'carry' ? (
        <>
      <Card testID="personal-carry-forward-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          {t(data.locale, 'carryForwardTitle')}
        </Text>
        {monthSummary ? (
          <ListItem
            title={`${monthSummary.monthKey} -> ${monthSummary.nextMonthKey}`}
            subtitle={`${monthSummary.carryForwardItems.length} ${t(data.locale, 'reimbursableAwaiting')}`}
            testID="carry-forward-summary-row"
            right={
              <Amount
                amountMinor={monthSummary.reimbursableAwaitingMinor}
                currency={monthSummary.currency}
              />
            }
          />
        ) : null}
        {monthSummary?.carryForwardItems.map((item, idx) => (
          <ListItem
            key={item.id}
            title={item.merchant}
            subtitle={
              item.reimbursementStatus === 'reimbursed'
                ? t(data.locale, 'reimbursableCleared')
                : t(data.locale, 'reimbursableAwaiting')
            }
            testID={`carry-forward-item-${idx}`}
            right={<Amount amountMinor={item.amountMinor} currency={item.currency} />}
            onPress={() =>
              void onUpdateReimbursement(
                item.id,
                item.reimbursementStatus === 'awaiting_payment'
                  ? 'reimbursed'
                  : 'awaiting_payment'
              )
            }
          />
        ))}
      </Card>

        </>
      ) : null}

      {tab === 'space' ? (
      <Card>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>New Private Space</Text>
        <Input
          label="Space Name"
          value={newSpaceName}
          onChangeText={setNewSpaceName}
          placeholder="e.g. Side Business"
          testID="personal-new-space-input"
        />
        <Input
          label="Currency"
          value={newSpaceCurrency}
          onChangeText={setNewSpaceCurrency}
          placeholder="CAD"
          autoCapitalize="characters"
          testID="personal-new-space-currency-input"
        />
        <View style={styles.chipRow}>
          {(['standard', 'debt'] as const).map((k) => (
            <Chip
              key={k}
              label={k === 'standard' ? 'Standard' : 'Debt Account'}
              selected={newSpaceKind === k}
              testID={`personal-new-space-kind-${k}`}
              onPress={() => setNewSpaceKind(k)}
            />
          ))}
        </View>
        <Button
          label="Create Space"
          variant="secondary"
          disabled={busy || !newSpaceName.trim()}
          testID="personal-create-space-btn"
          onPress={() => void handleCreateSpace()}
        />
      </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  autoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacing.sm },
  monthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: 6,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  spaceRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs },
  segment: { flex: 1, flexDirection: 'row', padding: 4, gap: 4, borderRadius: tokens.radius.pill, borderWidth: 1 },
  kindSegment: { flex: 0, marginBottom: tokens.spacing.sm },
  dayBlock: { gap: 2 },
  dayHeading: { paddingTop: tokens.spacing.sm, paddingBottom: 2 },
  catDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  catDotInner: { width: 12, height: 12, borderRadius: 6 },
  segmentItem: { flex: 1, paddingVertical: 8, paddingHorizontal: 4, borderRadius: tokens.radius.pill, alignItems: 'center' },
  plusBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  hero: { borderRadius: tokens.radius.hero, borderWidth: 1, padding: tokens.spacing.md, gap: tokens.spacing.md },
  tagPill: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: tokens.radius.pill, borderWidth: 1 },
  donutWrap: { alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  donutLabel: { textAlign: 'center', maxWidth: 110 },
  donutCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center', paddingHorizontal: tokens.spacing.md },
  legend: { gap: tokens.spacing.xs, paddingTop: tokens.spacing.sm, borderTopWidth: 1 },
  legendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legendName: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  reportsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    paddingVertical: tokens.spacing.md,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  container: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  screenTitle: {
    fontSize: tokens.typography.sizes.display,
    fontWeight: tokens.typography.weights.bold,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.sm,
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
    marginBottom: tokens.spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  spacer: {
    height: tokens.spacing.sm,
  },
  error: {
    fontSize: tokens.typography.sizes.body,
    marginTop: tokens.spacing.xs,
  },
  budgetRight: {
    alignItems: 'flex-end',
  },
  overBudgetText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
});
