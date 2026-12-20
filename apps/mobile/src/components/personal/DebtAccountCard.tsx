import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  currencyExponent,
  formatMinorUnits,
  groupThousands,
  settleFull,
  settlePartial,
  type DebtBalance,
  type DebtPaymentInput,
} from '@divitap/core';
import { Button, Card, Chip, Input, tokens, type, useTheme } from '@divitap/ui';
import { parseMajorToMinor } from '../../utils/formatting';

const money = (minor: number, currency: string) =>
  `${currency} ${groupThousands(formatMinorUnits(minor, currencyExponent(currency)))}`;

/** Debt profile header: brought forward, charges, payments, owed, plus the Settle balance sheet. */
export function DebtAccountCard({
  balance,
  locale,
  onPay,
}: {
  balance: DebtBalance;
  locale: Parameters<typeof parseMajorToMinor>[2];
  onPay: (payment: DebtPaymentInput) => Promise<void>;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'full' | 'partial'>('full');
  const [amountText, setAmountText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    let result;
    if (mode === 'full') result = settleFull(balance);
    else {
      const minor = parseMajorToMinor(amountText, balance.currency, locale);
      result = minor === null ? ({ ok: false, error: 'Enter a valid amount (e.g. 50.00).' } as const) : settlePartial(balance, minor);
    }
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onPay(result.payment);
      setOpen(false);
      setAmountText('');
    } finally {
      setBusy(false);
    }
  };

  const rows: ReadonlyArray<readonly [string, number, string]> = [
    ['Brought forward', balance.broughtForwardMinor, 'brought-forward'],
    ['Charges', balance.chargesMinor, 'charges'],
    ['Payments', balance.paymentsMinor, 'payments'],
    ['Owed', balance.closingMinor, 'owed'],
  ];

  return (
    <Card testID="personal-debt-card">
      <View style={styles.grid}>
        {rows.map(([label, minor, id]) => (
          <View key={id} style={styles.cell} testID={`personal-debt-${id}`}>
            <Text style={[type.labelSm, { color: colors.textMuted }]}>{label}</Text>
            <Text style={[type.titleMd, { color: id === 'owed' && minor > 0 ? colors.owe : colors.text }]}>
              {money(minor, balance.currency)}
            </Text>
          </View>
        ))}
      </View>
      <Button
        label="Settle balance"
        variant="secondary"
        disabled={balance.closingMinor <= 0}
        testID="personal-debt-settle-btn"
        onPress={() => setOpen((v) => !v)}
      />
      {open ? (
        <View style={styles.sheet} testID="personal-debt-settle-sheet">
          <View style={styles.chips}>
            {(['full', 'partial'] as const).map((m) => (
              <Chip
                key={m}
                label={m === 'full' ? 'Full' : 'Partial'}
                selected={mode === m}
                testID={`personal-debt-mode-${m}`}
                onPress={() => {
                  setMode(m);
                  setError(null);
                }}
              />
            ))}
          </View>
          {mode === 'partial' ? (
            <Input
              label={`Amount (${balance.currency})`}
              value={amountText}
              onChangeText={setAmountText}
              placeholder="0.00"
              keyboardType="decimal-pad"
              testID="personal-debt-amount-input"
            />
          ) : (
            <Text style={[type.bodyMd, { color: colors.textMuted }]}>{`Pays ${money(balance.closingMinor, balance.currency)} in full.`}</Text>
          )}
          {error ? (
            <Text style={{ color: colors.negative }} testID="personal-debt-error">
              {error}
            </Text>
          ) : null}
          <Button label="Record payment" disabled={busy} testID="personal-debt-confirm-btn" onPress={() => void submit()} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.md, marginBottom: tokens.spacing.md },
  cell: { minWidth: '45%', flexGrow: 1, gap: tokens.spacing.xs },
  sheet: { gap: tokens.spacing.sm, marginTop: tokens.spacing.md },
  chips: { flexDirection: 'row', gap: tokens.spacing.sm },
});
