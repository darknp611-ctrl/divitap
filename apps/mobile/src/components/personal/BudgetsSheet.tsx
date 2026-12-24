import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  buildMonthCloseSummary,
  computeBudgetProgress,
  computeSharedShareMinorForMonth,
  csvFileName,
  generateReimbursementCsv,
  type BudgetRule,
} from '@divitap/core';
import { BottomSheet, Button, Chip, Input, tokens, type, useTheme } from '@divitap/ui';
import type { LocalPersonalSpace, PersonalEntryRecord } from '../../data/localDb';
import { t } from '../../i18n';
import { reportError } from '../../observability';
import type { AppDataSnapshot } from '../../types/navigation';
import { formatMinorPlain, parseMajorToMinor } from '../../utils/formatting';
import { plainMoney, plainSymbol } from '../../utils/money';
import { shareCsv } from '../../utils/shareCsv';
import { Icon } from '../Icon';

const ALL = 'ALL';

export interface BudgetActions {
  onSaveBudget: (budget: Omit<BudgetRule, 'id'> & { id?: string }) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
  onMarkPaidBack: (entry: PersonalEntryRecord) => Promise<void>;
}

/** One profile's budgets, its month added up, and the work expenses someone still has to pay back. */
export function BudgetsSheet({ data, space, monthKey, onClose, onSaveBudget, onDeleteBudget, onMarkPaidBack }: BudgetActions & {
  data: AppDataSnapshot;
  space: LocalPersonalSpace;
  monthKey: string;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { locale } = data;
  const entries = data.personalEntries.filter((e) => e.spaceId === space.id);
  const [category, setCategory] = useState(ALL);
  const [limitText, setLimitText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const money = (minor: number) => plainMoney(minor, space.currency);
  const nameOf = (c: string) => (c === ALL ? t(locale, 'budgetAll') : c);
  const progress = computeBudgetProgress(data.budgets, entries, monthKey, space.id, space.currency);
  const shared = computeSharedShareMinorForMonth(data.ledgerEntries, data.currentUserId, monthKey, space.currency);
  const month = buildMonthCloseSummary(entries, shared, monthKey, space.id, space.currency);
  const waiting = entries.filter((e) => month.carryForwardItems.some((c) => c.id === e.id));
  const categories = [ALL, ...new Set(entries.filter((e) => e.kind !== 'income').map((e) => e.category))].slice(0, 12);

  /** Runs one change at a time; the app itself says when saving failed. */
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await action();
    } catch (err) {
      reportError(err, 'budgets-sheet');
      setNote(t(locale, 'saveFailedTitle'));
    } finally {
      setBusy(false);
    }
  };
  const pick = (c: string) => {
    setCategory(c);
    const current = progress.find((b) => b.category === c);
    setLimitText(current ? formatMinorPlain(current.limitMinor, space.currency, locale) : '');
  };
  const save = () => {
    const limitMinor = parseMajorToMinor(limitText, space.currency, locale);
    if (limitMinor === null || limitMinor <= 0) {
      setNote(t(locale, 'entryBadAmount'));
      return;
    }
    void run(async () => {
      // One budget per category: saving again changes it.
      await onSaveBudget({ id: progress.find((b) => b.category === category)?.budgetId, spaceId: space.id, category, limitMinor, currency: space.currency });
      setLimitText('');
    });
  };
  const exportClaims = () =>
    run(async () => {
      const { csv, itemCount } = generateReimbursementCsv(entries, monthKey);
      if (itemCount === 0) setNote(t(locale, 'repEmpty'));
      else await shareCsv(csvFileName(`${space.name} ${monthKey}`, new Date()), csv);
    });

  const Line = ({ label, minor, testID }: { label: string; minor: number; testID: string }) => (
    <View style={styles.line}>
      <Text style={[type.bodyMd, styles.flex, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[type.titleMd, { color: colors.text }]} testID={testID}>{money(minor)}</Text>
    </View>
  );

  return (
    <BottomSheet visible title={t(locale, 'budgetTitle')} subtitle={`${space.name} · ${monthKey}`} onClose={onClose} testID="personal-budgets-sheet">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {progress.length === 0 ? <Text style={[type.bodyMd, { color: colors.textMuted }]}>{t(locale, 'budgetNone')}</Text> : null}
        {progress.map((b, idx) => (
          <View key={b.budgetId} style={styles.budget} testID={`personal-budget-${idx}`}>
            <View style={styles.line}>
              <Text style={[type.titleMd, styles.flex, { color: colors.text }]} numberOfLines={1}>{nameOf(b.category)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(locale, 'budgetRemove').replace('{name}', () => nameOf(b.category))}
                hitSlop={12}
                disabled={busy}
                onPress={() => void run(() => onDeleteBudget(b.budgetId))}
                testID={`personal-budget-remove-${idx}`}
              >
                <Icon name="delete-outline" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
            <View style={[styles.track, { backgroundColor: colors.surfaceHigh }]}>
              <View style={[styles.fill, { width: `${Math.min(100, b.percentUsed)}%`, backgroundColor: b.isOverBudget ? colors.owe : colors.primaryFill }]} />
            </View>
            <Text style={[type.bodySm, { color: b.isOverBudget ? colors.owe : colors.textMuted }]}>
              {t(locale, b.isOverBudget ? 'budgetOver' : 'budgetLeft')
                .replace('{amount}', () => money(Math.abs(b.remainingMinor)))
                .replace('{limit}', () => money(b.limitMinor))}
            </Text>
          </View>
        ))}
        <View style={styles.chips}>
          {categories.map((c) => (
            <Chip key={c} label={nameOf(c)} tone="primary" selected={category === c} onPress={() => pick(c)} testID={`personal-budget-category-${c}`} />
          ))}
        </View>
        <Input label={`${t(locale, 'budgetLimit')} (${plainSymbol(space.currency)})`} value={limitText} onChangeText={setLimitText} keyboardType="decimal-pad" testID="personal-budget-limit-input" />
        <Button label={t(locale, 'budgetSave')} disabled={busy} onPress={save} testID="personal-budget-save-btn" />

        <View style={[styles.section, { borderTopColor: colors.border }]} testID="personal-month-summary">
          <Text style={[type.titleMd, { color: colors.text }]}>{t(locale, 'budgetMonth')}</Text>
          <Line label={t(locale, 'budgetOwn')} minor={month.personalSpendMinor} testID="personal-month-own" />
          <Line label={t(locale, 'budgetShared')} minor={month.sharedShareMinor} testID="personal-month-shared" />
          <Line label={t(locale, 'chartsTotal')} minor={month.combinedTotalMinor} testID="personal-month-total" />
        </View>

        <View style={[styles.section, { borderTopColor: colors.border }]} testID="personal-claims">
          <Text style={[type.titleMd, { color: colors.text }]}>{t(locale, 'claimTitle')}</Text>
          <Text style={[type.bodySm, { color: colors.textMuted }]}>{t(locale, 'claimHint')}</Text>
          <Line label={t(locale, 'claimWaiting')} minor={month.reimbursableAwaitingMinor} testID="personal-claims-waiting" />
          <Line label={t(locale, 'claimDone')} minor={month.reimbursedMinor} testID="personal-claims-done" />
          {waiting.map((e, idx) => (
            <View key={e.id} style={styles.line} testID={`personal-claim-${idx}`}>
              <Text style={[type.bodyMd, styles.flex, { color: colors.text }]} numberOfLines={1}>{`${e.merchant} · ${money(e.amountMinor)}`}</Text>
              <Button label={t(locale, 'claimMark')} variant="ghost" disabled={busy} onPress={() => void run(() => onMarkPaidBack(e))} testID={`personal-claim-mark-${idx}`} />
            </View>
          ))}
          <Button label={t(locale, 'claimExport')} variant="secondary" disabled={busy} onPress={() => void exportClaims()} testID="personal-claims-export-btn" />
        </View>
        {note ? <Text style={[type.bodySm, { color: colors.textMuted }]} accessibilityLiveRegion="polite" testID="personal-budget-note">{note}</Text> : null}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 460 },
  body: { gap: tokens.spacing.md },
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  budget: { gap: tokens.spacing.xs },
  track: { height: 8, borderRadius: tokens.radius.pill, overflow: 'hidden' },
  fill: { height: 8, borderRadius: tokens.radius.pill },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
  section: { borderTopWidth: 1, paddingTop: tokens.spacing.md, gap: tokens.spacing.sm },
});
