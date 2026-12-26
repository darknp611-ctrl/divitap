import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PAID_FROM_METHODS, settleFull, settlePartial, type DebtBalance, type DebtPaymentInput, type PaidFrom } from '@divitap/core';
import { BottomSheet, Button, Chip, Input, tokens, type, useTheme } from '@divitap/ui';
import { parseMajorToMinor } from '../../utils/formatting';
import { plainSymbol, personalMoney as money } from '../../utils/money';
import { useT } from '../../i18n';

type Locale = Parameters<typeof parseMajorToMinor>[2];

/** Settle Debt Balance: outstanding, amount, paid-from, Settle Full / Settle Partial. Appends a new payment record. */
export function SettleSheet({
  visible,
  balance,
  monthKey,
  locale,
  onClose,
  onPay,
}: {
  visible: boolean;
  balance: DebtBalance;
  monthKey: string;
  locale: Locale;
  onClose: () => void;
  onPay: (payment: DebtPaymentInput) => Promise<void>;
}) {
  const tr = useT();
  const { colors } = useTheme();
  const [amountText, setAmountText] = useState('');
  const [paidFrom, setPaidFrom] = useState<PaidFrom>('Cash');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (full: boolean) => {
    let result;
    if (full) result = settleFull(balance, paidFrom);
    else {
      const minor = parseMajorToMinor(amountText, balance.currency, locale);
      result = minor === null ? ({ ok: false, error: tr('uiEnterAPositiveSettlementAmount') } as const) : settlePartial(balance, minor, balance.currency, paidFrom);
    }
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onPay(result.payment);
      setAmountText('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} title={tr('uiSettleDebtBalance')} subtitle={tr('uiOutstanding01', monthKey, money(balance.closingMinor, balance.currency))} onClose={onClose} hideDone testID="personal-settle-sheet">
      <Input label={tr('uiAmount0', plainSymbol(balance.currency))} value={amountText} onChangeText={setAmountText} placeholder="0.00" keyboardType="decimal-pad" testID="personal-debt-amount-input" />
      <Text style={[type.labelSm, { color: colors.textMuted }]}>{tr('uiPaidFrom')}</Text>
      <View style={styles.chips}>
        {PAID_FROM_METHODS.map((m) => (
          <Chip key={m} label={m} selected={paidFrom === m} testID={`personal-debt-paid-from-${m.split(' ')[0].toLowerCase()}`} onPress={() => setPaidFrom(m)} />
        ))}
      </View>
      {error ? <Text style={{ color: colors.negative }} testID="personal-debt-error">{error}</Text> : null}
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label={tr('uiSettleFull')} disabled={busy} testID="personal-debt-settle-full-btn" onPress={() => void submit(true)} />
        </View>
        <View style={styles.flex}>
          <Button label={tr('uiSettlePartial')} variant="secondary" disabled={busy} testID="personal-debt-settle-partial-btn" onPress={() => void submit(false)} />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
  actions: { flexDirection: 'row', gap: tokens.spacing.sm },
  flex: { flex: 1 },
});
