import React from 'react';
import { currencyExponent, formatMinorUnits, groupThousands } from '@divitap/core';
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
  /** Draws the currency code smaller than the figure; the text read out stays the same. */
  smallCurrency?: boolean;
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
  smallCurrency = false,
  symbol,
  testID,
}: AmountProps) {
  const { colors } = useTheme();
  const absMajor = groupThousands(formatMinorUnits(Math.abs(amountMinor), currencyExponent(currency)));
  const sign = direction === 'owed' ? '+' : direction === 'owe' ? '−' : '';
  const defaultLabel =
    direction === 'owed' ? 'owed to you' : direction === 'owe' ? 'you owe' : '';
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
        {smallCurrency ? (
          <Text style={{ fontSize: Math.round(fontSize * 0.45) }}>{symbol ?? currency} </Text>
        ) : (
          `${symbol ?? currency} `
        )}
        {absMajor}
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
