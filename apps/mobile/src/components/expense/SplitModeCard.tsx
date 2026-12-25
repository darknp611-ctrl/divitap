import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { type SplitType } from '@divitap/core';
import { Amount, Card, Input, ListItem, compactText, useTheme } from '@divitap/ui';
import type { KeyboardTypeOptions } from 'react-native';
import type { SplitResult, SplitTexts } from '../../utils/splitForm';
import { SectionHead } from './parts';
import { styles } from './styles';
import { useT, type TranslationKey } from '../../i18n';

const SPLIT_TYPES: ReadonlyArray<{ readonly id: SplitType; readonly label: TranslationKey }> = [
  { id: 'equal', label: 'uiEqual' },
  { id: 'exact', label: 'uiExact' },
  { id: 'percent', label: 'uiPercent' },
  { id: 'shares', label: 'uiShares' },
  { id: 'adjustment', label: 'uiAdjust' },
  { id: 'manual_itemized', label: 'uiItemized' },
];

const SPLIT_NOTES: Record<SplitType, TranslationKey> = {
  equal: 'splitNoteEqual',
  exact: 'splitNoteExact',
  percent: 'splitNotePercent',
  shares: 'splitNoteShares',
  adjustment: 'splitNoteAdjust',
  manual_itemized: 'splitNoteItemized',
};

/** The box each person gets in a mode: its label, what is in it before typing, and its keyboard. */
const FIELDS: Record<keyof SplitTexts, { id: string; label: TranslationKey; empty: string; placeholder: string; keyboard: KeyboardTypeOptions }> = {
  exact: { id: 'exact', label: 'ui0Exact1', empty: '', placeholder: '0.00', keyboard: 'decimal-pad' },
  percent: { id: 'percent', label: 'ui0Percent', empty: '', placeholder: '50.00', keyboard: 'decimal-pad' },
  shares: { id: 'shares', label: 'ui0Shares', empty: '1', placeholder: '1', keyboard: 'number-pad' },
  adjustment: { id: 'adjustment', label: 'ui0Adjustment1', empty: '0', placeholder: '0.00 or -2.00', keyboard: 'numbers-and-punctuation' },
  manual_itemized: { id: 'itemized', label: 'ui0Had1', empty: '', placeholder: '0.00', keyboard: 'decimal-pad' },
};

/** How the expense is split, and what each person's part is. */
export function SplitModeCard({ splitType, onSplitType, participantIds, nameOf, currency, texts, onText, result }: {
  splitType: SplitType;
  onSplitType: (next: SplitType) => void;
  participantIds: readonly string[];
  nameOf: (participantId: string) => string;
  currency: string;
  texts: SplitTexts;
  onText: (mode: keyof SplitTexts, participantId: string, text: string) => void;
  result: SplitResult;
}) {
  const tr = useT();
  const { colors } = useTheme();
  const field = splitType === 'equal' ? null : FIELDS[splitType];
  return (
    <Card style={styles.card}>
      <SectionHead title={tr('uiSplitMode')} note={tr(SPLIT_NOTES[splitType])} />
      <View style={styles.grid}>
        {SPLIT_TYPES.map((st) => {
          const on = splitType === st.id;
          return (
            <Pressable
              key={st.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => onSplitType(st.id)}
              style={[styles.gridCell, { backgroundColor: on ? colors.primaryFill : colors.surfaceMuted }]}
              testID={`split-type-${st.id}`}
            >
              <Text {...compactText} style={[styles.gridText, { color: on ? colors.onPrimary : colors.text }]}>{tr(st.label)}</Text>
            </Pressable>
          );
        })}
      </View>
      {splitType !== 'equal' && field ? (
        <View style={styles.splitInputs}>
          {splitType === 'manual_itemized' ? (
            <Text style={[styles.label, { color: colors.textMuted }]}>{tr('uiEnterWhatEachPersonHadTax')}</Text>
          ) : null}
          {participantIds.map((pid, idx) => (
            <Input
              key={`${splitType}-${pid}`}
              label={tr(field.label, nameOf(pid), currency)}
              value={texts[splitType][pid] ?? field.empty}
              onChangeText={(text) => onText(splitType, pid, text)}
              placeholder={field.placeholder}
              keyboardType={field.keyboard}
              testID={`split-${field.id}-input-${idx}`}
            />
          ))}
          {splitType !== 'manual_itemized' ? null : result.restMinor !== undefined ? (
            <ListItem
              title={tr('uiLeftToShareEqually')}
              subtitle={participantIds.length === 1 ? tr('uiBetween1Person') : tr('uiBetween0People', participantIds.length)}
              testID="itemized-remainder"
              right={<Amount amountMinor={result.restMinor} currency={currency} />}
            />
          ) : result.error ? (
            <Text style={[styles.error, { color: colors.warning }]} testID="itemized-error" accessibilityLiveRegion="polite">
              {result.error}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
