import React from 'react';
import { useUiText } from '../theme/uiText';
import { currencyExponent, formatMinorUnits, groupThousands, withSymbol } from '@divitap/core';
import { StyleSheet, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface AmountProps {
  amountMinor: number;
  currency: string;
  direction?: 'owed' | 'owe' | 'neutral';
  label?: string;
  size?: 'display' | 'title' | 'subtitle' | 'body';
  align?: 'start' | 'end';
  /** Overrides the direction colour, for amounts drawn on a coloured surface. */
  color?: string;
  /** Drawn instead of the currency code, such as "$". The code is still read out. */
  symbol?: string;
  testID?: string;
}

export function Amount({
  amountMinor,
  currency,
  direction = 'neutral',
  label,
  size = 'body',
  align = 'end',
  color: colorOverride,
  symbol,
  testID,
}: AmountProps) {
  const { colors } = useTheme();
  const words = useUiText();
  const absMajor = groupThousands(formatMinorUnits(Math.abs(amountMinor), currencyExponent(currency)));
  const sign = direction === 'owed' ? '+' : direction === 'owe' ? '−' : '';
  const defaultLabel =
    direction === 'owed' ? words.owedToYou : direction === 'owe' ? words.youOwe : '';
  const resolvedLabel = label ?? defaultLabel;

  const color =
    colorOverride ??
    (direction === 'owed'
      ? colors.positive
      : direction === 'owe'
      ? colors.negative
      : colors.text);

  const fontSize = tokens.typography.sizes[size];

  return (
    <View style={[styles.container, align === 'start' && styles.containerStart]}>
      <Text
        testID={testID}
        accessibilityLabel={`${sign}${currency} ${absMajor}${resolvedLabel ? `, ${resolvedLabel}` : ''}`}
        style={[styles.amount, { color, fontSize }]}
      >
        {sign}
        {withSymbol(symbol ?? currency, absMajor)}
      </Text>
      {resolvedLabel ? (
        <Text style={[styles.label, { color }]}>{resolvedLabel}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'flex-end',
  },
  containerStart: {
    alignItems: 'flex-start',
  },
  amount: {
    fontWeight: tokens.typography.weights.bold,
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
  },
});
