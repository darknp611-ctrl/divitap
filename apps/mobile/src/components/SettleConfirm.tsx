import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { openTotals, settlementEntries, type LedgerEntry, type OpenDebt } from '@divitap/core';
import { BottomSheet, Button, tokens, type, useTheme } from '@divitap/ui';
import { t, type AppLocale } from '../i18n';
import { createUuidV4 } from '../utils/formatting';
import { plainMoney } from '../utils/money';

export interface SettleConfirmProps {
  locale: AppLocale;
  name: string;
  /** Everything open between the two people, one per place and currency. */
  debts: readonly OpenDebt[];
  /** Null: the direct balance. */
  placeName: (groupId: string | null) => string;
  createdBy: string;
  onSettle: (entries: LedgerEntry[]) => Promise<void>;
  /** Several currencies: opens Settle Up filled in with one of the debts. */
  onOpenSettleUp: (debt: OpenDebt) => void;
  onClose: () => void;
}

/** What a slide asks before anything is saved. */
export function SettleConfirm({ locale, name, debts, placeName, createdBy, onSettle, onOpenSettleUp, onClose }: SettleConfirmProps) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const totals = openTotals(debts);
  const many = totals.length > 1;
  const open = debts.filter((d) => totals.some((x) => x.currency === d.currency));
  // Two dollar currencies would look the same here, so the code is added.
  const money = (minor: number, currency: string) => `${plainMoney(minor, currency)}${many ? ` ${currency}` : ''}`;

  const settle = async () => {
    // A second tap can arrive before the button is drawn as disabled.
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await onSettle(settlementEntries(open, { createdBy, description: 'Settlement payment', nowMs: Date.now(), newId: createUuidV4 }));
      onClose();
    } catch {
      saving.current = false; // the app already said that saving failed
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible title={t(locale, 'settleConfirmTitle').replace('{name}', () => name)} onClose={onClose} hideDone testID="settle-confirm-sheet">
      {open.map((d) => (
        <View key={`${d.groupId}-${d.currency}`} style={styles.row}>
          <View style={styles.flex}>
            <Text style={[type.titleMd, { color: colors.text }]} numberOfLines={1}>
              {t(locale, d.theyOweMinor > 0 ? 'settleTheyPay' : 'settleYouPay').replace('{name}', () => name)}
            </Text>
            <Text style={[type.bodySm, { color: colors.textMuted }]} numberOfLines={1}>
              {placeName(d.groupId)}
            </Text>
          </View>
          <Text style={[type.titleMd, { color: d.theyOweMinor > 0 ? colors.positive : colors.negative }]}>{money(d.theyOweMinor, d.currency)}</Text>
        </View>
      ))}
      <Text style={[type.bodySm, { color: colors.textMuted }]}>{t(locale, many ? 'settleManyCurrencies' : 'settleRecordOnly')}</Text>
      {many ? (
        <Button label={t(locale, 'settleOpenBtn')} onPress={() => onOpenSettleUp(open[0])} testID="settle-confirm-open-btn" />
      ) : totals[0] ? (
        <Button
          label={t(locale, 'settleConfirmBtn').replace('{amount}', () => money(totals[0].theyOweMinor, totals[0].currency))}
          disabled={busy}
          onPress={() => void settle()}
          testID="settle-confirm-btn"
        />
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.md },
});
