import React from 'react';
import { useUiText } from '../theme/uiText';
import { currencyExponent, formatMinorUnits } from '@divitap/core';
import { StyleSheet, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface BalanceChipProps {
  amountMinor: number;
  currency: string;
  direction?: 'owed' | 'owe' | 'settled';
  label?: string;
  testID?: string;
}

export function BalanceChip({
  amountMinor,
  currency,
  direction,
  label,
  testID,
}: BalanceChipProps) {
  const { colors } = useTheme();
  const words = useUiText();
  const resolvedDirection =
    direction ?? (amountMinor > 0 ? 'owed' : amountMinor < 0 ? 'owe' : 'settled');

  const absMajor = formatMinorUnits(Math.abs(amountMinor), currencyExponent(currency));
  const sign = resolvedDirection === 'owed' ? '+' : resolvedDirection === 'owe' ? '−' : '';
  const defaultLabel =
    resolvedDirection === 'owed'
      ? words.owesYou
      : resolvedDirection === 'owe'
      ? words.youOwe
      : words.settled;
  const textLabel = label ?? defaultLabel;

  const palette =
    resolvedDirection === 'owed'
      ? { bg: colors.positiveSoft, border: colors.positive, fg: colors.positive }
      : resolvedDirection === 'owe'
      ? { bg: colors.negativeSoft, border: colors.negative, fg: colors.negative }
      : { bg: colors.surfaceMuted, border: colors.border, fg: colors.textMuted };

  return (
    <View
      testID={testID}
      accessibilityLabel={`${textLabel} ${sign}${currency} ${absMajor}`}
      style={[
        styles.pill,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
      ]}
    >
      <Text style={[styles.label, { color: palette.fg }]}>
        {textLabel} {sign}
        {currency} {absMajor}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 32,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
    fontVariant: ['tabular-nums'],
  },
});
