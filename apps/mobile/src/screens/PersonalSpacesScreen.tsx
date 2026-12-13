import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Wallet } from 'lucide-react-native';
import {
  buildMonthCloseSummary,
  computeBudgetProgress,
  suggestForMerchant,
  type BudgetRule,
} from '@divitap/core';
import {
  Amount,
  GradientSurface,
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  ListItem,
  Toggle,
  tokens,
  useTheme,
} from '@divitap/ui';
import type { PersonalEntryRecord } from '../data/localDb';
import { t } from '../i18n';
import { PageTitle } from '../components/PageTitle';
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
  onCreateSpace: (name: string, currency: string) => Promise<void>;
  onUpdateReimbursement: (
    entryId: string,
    status: PersonalEntryRecord['reimbursementStatus']
  ) => Promise<void>;
  onSaveBudget: (budget: Omit<BudgetRule, 'id'> & { id?: string }) => Promise<void>;
  onLearnMerchantRule: (merchant: string, category: string) => Promise<void>;
  onOpenInsights: () => void;
}

const CATEGORIES = ['General', 'Food', 'Transport', 'Utilities', 'Work'] as const;
const BUDGET_CATEGORIES = ['ALL', ...CATEGORIES] as const;

export function PersonalSpacesScreen({
  data,
  onAddPersonalEntry,
  onCreateSpace,
  onUpdateReimbursement,
  onSaveBudget,
  onLearnMerchantRule,
  onOpenInsights,
}: PersonalSpacesScreenProps) {
  const { colors } = useTheme();
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(
    data.personalSpaces[0]?.id ?? null
  );
  const activeSpace =
    data.personalSpaces.find((s) => s.id === selectedSpaceId) ?? data.personalSpaces[0] ?? null;

  const [monthKey] = useState(currentMonthKey());
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState<string>('General');
  const [isReimbursable, setIsReimbursable] = useState(false);
  const [budgetCategory, setBudgetCategory] = useState<string>('ALL');
  const [budgetLimitText, setBudgetLimitText] = useState('');
  const [newSpaceName, setNewSpaceName] = useState('');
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

  const personalSpendMinor = monthSummary?.personalSpendMinor ?? 0;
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
        isReimbursable,
        reimbursementStatus: isReimbursable ? 'awaiting_payment' : 'none',
        isMonthClosing: false,
        createdAtMs: Date.now(),
      };
      await onAddPersonalEntry(entry);
      if (merchant.trim()) {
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
      await onCreateSpace(newSpaceName.trim(), data.homeCurrency);
      setNewSpaceName('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} testID="personal-spaces-screen">
      <PageTitle title={t(data.locale, 'navPersonal')} badge={monthKey} testID="personal-month-badge" />

      <View style={styles.chipRow}>
        {data.personalSpaces.map((s, idx) => (
          <Chip
            key={s.id}
            label={`${s.name} (${s.currency})`}
            selected={activeSpace?.id === s.id}
            testID={`personal-space-chip-${idx}`}
            onPress={() => setSelectedSpaceId(s.id)}
          />
        ))}
      </View>

      <GradientSurface
        colors={[colors.heroStart, colors.heroMid, colors.heroEnd]}
        style={[styles.heroCard, { borderColor: colors.border }]}
        testID="personal-monthly-summary-card"
      >
        <Text style={[styles.heroTitle, { color: colors.onTile }]}>Monthly Total ({monthKey})</Text>
        <View style={[styles.heroRow, { borderBottomColor: colors.onTile }]}>
          <Text style={[styles.heroText, { color: colors.onTile }]}>Personal Expenses</Text>
          <Amount amountMinor={personalSpendMinor} currency={spaceCurrency} color={colors.onTile} />
        </View>
        <View style={[styles.heroRow, { borderBottomColor: colors.onTile }]}>
          <Text style={[styles.heroText, { color: colors.onTile }]}>Your Share of Shared Expenses</Text>
          <Amount amountMinor={sharedShareMinor} currency={spaceCurrency} color={colors.onTile} />
        </View>
        <View style={styles.heroRow} testID="personal-combined-total-row">
          <View style={styles.heroCopy}>
            <Text style={[styles.heroTotalLabel, { color: colors.onTile }]}>Combined Personal Total</Text>
            <Text style={[styles.heroSub, { color: colors.onTile }]}>
              {`${carryForwardCount} uncleared reimbursable items`}
            </Text>
          </View>
          <Amount
            amountMinor={combinedMonthTotalMinor}
            currency={spaceCurrency}
            size="title"
            color={colors.onTile}
            testID="personal-combined-total-amount"
          />
        </View>
        <Button
          label={t(data.locale, 'openInsightsBtn')}
          variant="ghost"
          testID="personal-open-insights-btn"
          onPress={onOpenInsights}
        />
      </GradientSurface>

      <Card testID="add-personal-entry-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Add Personal Expense</Text>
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
          placeholder="Coffee, transit, groceries..."
          testID="personal-merchant-input"
        />
        {merchantSuggestion ? (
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
          {CATEGORIES.map((c) => (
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
        <Toggle
          label="Reimbursable (carries forward if uncleared)"
          value={isReimbursable}
          testID="personal-reimbursable-toggle"
          onValueChange={setIsReimbursable}
        />
        {errorMsg ? (
          <Text style={[styles.error, { color: colors.negative }]}>{errorMsg}</Text>
        ) : null}
        <View style={styles.spacer} />
        <Button
          label="Add Personal Expense"
          disabled={busy || !activeSpace}
          icon={<Wallet color={colors.onPrimary} size={18} />}
          testID="personal-add-btn"
          onPress={() => void handleAddEntry()}
        />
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
          spaceEntries.map((item, idx) => (
            <ListItem
              key={item.id}
              title={item.merchant}
              subtitle={`${item.category}${item.isMonthClosing ? ' • CLOSING RECORD' : ''}${
                item.isReimbursable ? ` • ${item.reimbursementStatus}` : ''
              }`}
              testID={`personal-entry-item-${idx}`}
              right={
                <Amount amountMinor={item.amountMinor} currency={item.currency} />
              }
              onPress={
                item.isReimbursable
                  ? () =>
                      void onUpdateReimbursement(
                        item.id,
                        item.reimbursementStatus === 'awaiting_payment'
                          ? 'reimbursed'
                          : 'awaiting_payment'
                      )
                  : undefined
              }
            />
          ))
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
          <ListItem
            key={bp.budgetId}
            title={bp.category}
            subtitle={`${bp.percentUsed}%${bp.isOverBudget ? ` • ${t(data.locale, 'overBudgetBadge')}` : ''}`}
            testID={`budget-item-${idx}`}
            right={
              <View style={styles.budgetRight}>
                <Amount amountMinor={bp.spentMinor} currency={bp.currency} />
                {bp.isOverBudget ? (
                  <Text
                    style={[styles.overBudgetText, { color: colors.negative }]}
                    testID={`budget-over-badge-${idx}`}
                  >
                    {t(data.locale, 'overBudgetBadge')}
                  </Text>
                ) : null}
              </View>
            }
          />
        ))}
      </Card>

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

      <Card>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>New Private Space</Text>
        <Input
          label="Space Name"
          value={newSpaceName}
          onChangeText={setNewSpaceName}
          placeholder="e.g. Side Business"
          testID="personal-new-space-input"
        />
        <Button
          label="Create Space"
          variant="secondary"
          disabled={busy || !newSpaceName.trim()}
          testID="personal-create-space-btn"
          onPress={() => void handleCreateSpace()}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    borderRadius: tokens.radius.xl,
    borderWidth: 1,
    padding: tokens.spacing.md + tokens.spacing.xs,
    gap: tokens.spacing.sm,
  },
  heroTitle: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.xs,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
    paddingVertical: tokens.spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent',
  },
  heroText: {
    fontSize: tokens.typography.sizes.caption + 1,
    fontWeight: tokens.typography.weights.medium,
    flexShrink: 1,
  },
  heroCopy: {
    flex: 1,
  },
  heroTotalLabel: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  heroSub: {
    fontSize: tokens.typography.sizes.caption - 1,
    marginTop: 2,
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
