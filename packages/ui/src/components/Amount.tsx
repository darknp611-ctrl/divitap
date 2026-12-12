import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { currencySymbol } from '../format';

export interface AmountProps {
  amountMinor: number;
  currency: string;
  direction?: 'owed' | 'owe' | 'neutral';
  label?: string;
  size?: 'display' | 'title' | 'body';
  align?: 'start' | 'end';
  /** White text, for an amount sitting on a filled colour (the Home balance card). */
  inverse?: boolean;
  testID?: string;
}

export function Amount({
  amountMinor,
  currency,
  direction = 'neutral',
  label,
  size = 'body',
  align = 'end',
  inverse = false,
  testID,
}: AmountProps) {
  const { colors } = useTheme();
  const absMajor = (Math.abs(amountMinor) / 100).toFixed(2);
  const sign = direction === 'owed' ? '+' : direction === 'owe' ? '−' : '';
  const defaultLabel =
    direction === 'owed' ? 'owed to you' : direction === 'owe' ? 'you owe' : '';
  const resolvedLabel = label ?? defaultLabel;

  const color = inverse
    ? colors.onPrimary
    : direction === 'owed'
      ? colors.positive
      : direction === 'owe'
      ? colors.negative
      : colors.text;

  const fontSize = tokens.typography.sizes[size];

  return (
    <View style={[styles.container, align === 'start' && styles.containerStart]}>
      <Text
        testID={testID}
        accessibilityLabel={`${sign}${currency} ${absMajor}${resolvedLabel ? `, ${resolvedLabel}` : ''}`}
        style={[styles.amount, { color, fontSize }]}
      >
        {sign}
        {currencySymbol(currency)}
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
