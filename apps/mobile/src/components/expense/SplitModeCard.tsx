import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { type SplitType } from '@divitap/core';
import { Amount, Card, Input, ListItem, useTheme } from '@divitap/ui';
import type { KeyboardTypeOptions } from 'react-native';
import type { SplitResult, SplitTexts } from '../../utils/splitForm';
import { SectionHead } from './parts';
import { styles } from './styles';

const SPLIT_TYPES: ReadonlyArray<{ readonly id: SplitType; readonly label: string }> = [
  { id: 'equal', label: 'Equal' },
  { id: 'exact', label: 'Exact' },
  { id: 'percent', label: 'Percent' },
  { id: 'shares', label: 'Shares' },
  { id: 'adjustment', label: 'Adjust' },
  { id: 'manual_itemized', label: 'Itemized' },
];

const SPLIT_NOTES: Record<SplitType, string> = {
  equal: 'Divided equally',
  exact: 'Exact amounts',
  percent: 'By percentage',
  shares: 'By shares',
  adjustment: 'Equal plus adjustments',
  manual_itemized: 'Own items, rest shared equally',
};

/** The box each person gets in a mode: its label, what is in it before typing, and its keyboard. */
const FIELDS: Record<keyof SplitTexts, { id: string; label: (name: string, currency: string) => string; empty: string; placeholder: string; keyboard: KeyboardTypeOptions }> = {
  exact: { id: 'exact', label: (name, currency) => `${name} Exact (${currency})`, empty: '', placeholder: '0.00', keyboard: 'decimal-pad' },
  percent: { id: 'percent', label: (name) => `${name} Percent (%)`, empty: '', placeholder: '50.00', keyboard: 'decimal-pad' },
  shares: { id: 'shares', label: (name) => `${name} Shares`, empty: '1', placeholder: '1', keyboard: 'number-pad' },
  adjustment: { id: 'adjustment', label: (name, currency) => `${name} Adjustment (+/- ${currency})`, empty: '0', placeholder: '0.00 or -2.00', keyboard: 'numbers-and-punctuation' },
  manual_itemized: { id: 'itemized', label: (name, currency) => `${name} had (${currency})`, empty: '', placeholder: '0.00', keyboard: 'decimal-pad' },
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
  const { colors } = useTheme();
  const field = splitType === 'equal' ? null : FIELDS[splitType];
  return (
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
              onPress={() => onSplitType(st.id)}
              style={[styles.gridCell, { backgroundColor: on ? colors.primaryFill : colors.surfaceMuted }]}
              testID={`split-type-${st.id}`}
            >
              <Text style={[styles.gridText, { color: on ? colors.onPrimary : colors.text }]}>{st.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {splitType !== 'equal' && field ? (
        <View style={styles.splitInputs}>
          {splitType === 'manual_itemized' ? (
            <Text style={[styles.label, { color: colors.textMuted }]}>
              Enter what each person had, tax included. Everyone shares the rest equally.
            </Text>
          ) : null}
          {participantIds.map((pid, idx) => (
            <Input
              key={`${splitType}-${pid}`}
              label={field.label(nameOf(pid), currency)}
              value={texts[splitType][pid] ?? field.empty}
              onChangeText={(text) => onText(splitType, pid, text)}
              placeholder={field.placeholder}
              keyboardType={field.keyboard}
              testID={`split-${field.id}-input-${idx}`}
            />
          ))}
          {splitType !== 'manual_itemized' ? null : result.restMinor !== undefined ? (
            <ListItem
              title="Left to share equally"
              subtitle={`Between ${participantIds.length} ${participantIds.length === 1 ? 'person' : 'people'}`}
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
