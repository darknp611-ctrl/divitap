import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { localDay, type PersonalRecurring, type RecurrenceFrequency } from '@divitap/core';
import { BottomSheet, Button, Input, Toggle, tokens, type, useTheme } from '@divitap/ui';
import type { PersonalEntryRecord } from '../../data/localDb';
import { t, type AppLocale } from '../../i18n';
import { formatMinorPlain, parseMajorToMinor } from '../../utils/formatting';
import { plainSymbol } from '../../utils/money';
import { RepeatPicker } from './RepeatPicker';

/** Changes one personal entry: its name, its amount and whether it repeats. Mount it per entry. */
export function EditEntrySheet({ entry, rule, locale, onSave, onClose }: {
  entry: PersonalEntryRecord;
  /** The recurring payment it belongs to. */
  rule: PersonalRecurring | null;
  locale: AppLocale;
  onSave: (entry: PersonalEntryRecord, repeat: RecurrenceFrequency | null, rule: PersonalRecurring | null) => Promise<void>;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [name, setName] = useState(entry.merchant);
  const [amountText, setAmountText] = useState(formatMinorPlain(entry.amountMinor, entry.currency, locale));
  const [repeat, setRepeat] = useState<RecurrenceFrequency | null>(rule?.frequency ?? null);
  const [claim, setClaim] = useState(entry.isReimbursable);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const amountMinor = parseMajorToMinor(amountText, entry.currency, locale);
    if (amountMinor === null || amountMinor <= 0) {
      setError(t(locale, 'entryBadAmount'));
      return;
    }
    setBusy(true);
    try {
      await onSave(
        {
          ...entry,
          merchant: name.trim() || entry.merchant,
          amountMinor,
          isReimbursable: claim,
          reimbursementStatus: !claim ? 'none' : entry.isReimbursable ? entry.reimbursementStatus : 'awaiting_payment',
        },
        repeat,
        rule
      );
      onClose();
    } catch {
      // The app already said that saving failed; what was typed stays.
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible title={t(locale, 'entryEdit')} subtitle={`${localDay(entry.createdAtMs)} · ${entry.category}`} onClose={onClose} hideDone testID="personal-edit-sheet">
      <Input label={t(locale, 'entryName')} value={name} onChangeText={setName} testID="personal-edit-name-input" />
      <Input label={`${t(locale, 'bentoAmount')} (${plainSymbol(entry.currency)})`} value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad" testID="personal-edit-amount-input" />
      <RepeatPicker value={repeat} onChange={setRepeat} locale={locale} testID="personal-edit-repeat" />
      {rule && repeat === rule.frequency ? (
        <Text style={[type.bodySm, styles.note, { color: colors.textMuted }]} testID="personal-edit-next">
          {t(locale, 'repeatNext').replace('{date}', localDay(rule.nextDueMs))}
        </Text>
      ) : null}
      {entry.kind === 'income' || entry.paidFrom ? null : (
        <Toggle label={t(locale, 'claimToggle')} description={t(locale, 'claimHint')} value={claim} onValueChange={setClaim} testID="personal-edit-claim-toggle" />
      )}
      {error ? <Text style={[type.bodySm, styles.note, { color: colors.negative }]} testID="personal-edit-error">{error}</Text> : null}
      <Button label={t(locale, 'entrySave')} disabled={busy} onPress={() => void save()} testID="personal-edit-save-btn" />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({ note: { marginBottom: tokens.spacing.sm } });
