import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LedgerEntry } from '@divitap/core';
import { SUPPORTED_CURRENCIES } from '@divitap/core';
import { Button, Card, Chip, Input, tokens, useTheme } from '@divitap/ui';
import { ScreenHeader } from '../components/ScreenHeader';
import type { AppDataSnapshot } from '../types/navigation';
import { createUuidV4, formatMinorPlain, parseMajorToMinor } from '../utils/formatting';

export interface SettleUpScreenProps {
  data: AppDataSnapshot;
  groupId?: string;
  friendId?: string;
  initialFromId?: string;
  initialToId?: string;
  suggestedAmountMinor?: number;
  initialCurrency?: string;
  onSaveSettlement: (entry: LedgerEntry) => Promise<void>;
  onBack: () => void;
}

const CURRENCIES = SUPPORTED_CURRENCIES;

export function SettleUpScreen({
  data,
  groupId,
  friendId,
  initialFromId,
  initialToId,
  suggestedAmountMinor,
  initialCurrency,
  onSaveSettlement,
  onBack,
}: SettleUpScreenProps) {
  const { colors } = useTheme();

  const participants = useMemo(() => {
    const list: Array<{ id: string; label: string }> = [
      { id: data.currentUserId, label: data.authEmail ? `${data.currentUserName} (You)` : 'You' },
    ];
    if (groupId) {
      for (const m of data.groupMembers.filter((gm) => gm.groupId === groupId)) {
        const pid = m.userId ?? m.id;
        if (!list.some((x) => x.id === pid)) {
          list.push({ id: pid, label: m.displayName });
        }
      }
    }
    for (const f of data.friends) {
      if (!list.some((x) => x.id === f.id)) {
        list.push({ id: f.id, label: f.displayName });
      }
    }
    return list;
  }, [data.currentUserId, data.currentUserName, data.friends, data.groupMembers, groupId]);

  const [fromId, setFromId] = useState(initialFromId ?? data.currentUserId);
  const [toId, setToId] = useState(
    initialToId ?? participants.find((p) => p.id !== (initialFromId ?? data.currentUserId))?.id ?? data.currentUserId
  );
  const [amountText, setAmountText] = useState(
    suggestedAmountMinor && suggestedAmountMinor > 0 ? formatMinorPlain(suggestedAmountMinor, initialCurrency ?? data.homeCurrency) : ''
  );
  const [currency, setCurrency] = useState(initialCurrency ?? data.homeCurrency);
  const [note, setNote] = useState('Settlement payment');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    const amountMinor = parseMajorToMinor(amountText, currency, data.locale);
    if (amountMinor === null || amountMinor <= 0) {
      setErrorMsg('Enter a positive settlement amount (e.g. 12.50).');
      return;
    }
    if (fromId === toId) {
      setErrorMsg('Payer and recipient must be different people.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const id = createUuidV4();
      const entry: LedgerEntry = {
        id,
        idempotencyKey: createUuidV4(),
        kind: 'SETTLEMENT',
        groupId: groupId ?? null,
        friendLinkId: friendId ?? null,
        createdBy: data.currentUserId,
        amountMinor,
        currency,
        exchangeRateMicros: 1_000_000,
        baseCurrency: currency,
        splitType: 'exact',
        payers: [{ participantId: fromId, paidMinor: amountMinor }],
        splits: [{ participantId: toId, shareMinor: amountMinor }],
        description: note.trim() || 'Settlement payment',
        version: 1,
        createdAtMs: Date.now(),
      };
      await onSaveSettlement(entry);
      onBack();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="settle-up-screen">
      <ScreenHeader
        title="Settle Up"
        subtitle="Record-only partial or full settlement"
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={styles.container}>
        <Card>
          <Input
            label="Amount"
            value={amountText}
            onChangeText={setAmountText}
            placeholder="0.00"
            keyboardType="decimal-pad"
            testID="settle-amount-input"
          />
          <Text style={[styles.label, { color: colors.textMuted }]}>Currency</Text>
          <View style={styles.chipRow}>
            {CURRENCIES.map((c) => (
              <Chip
                key={c}
                label={c}
                selected={currency === c}
                testID={`settle-currency-${c}`}
                onPress={() => setCurrency(c)}
              />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={[styles.label, { color: colors.textMuted }]}>Who Paid</Text>
          <View style={styles.chipRow}>
            {participants.map((p, idx) => (
              <Chip
                key={p.id}
                label={p.label}
                selected={fromId === p.id}
                testID={`settle-from-${idx}`}
                onPress={() => setFromId(p.id)}
              />
            ))}
          </View>

          <Text style={[styles.label, { color: colors.textMuted, marginTop: tokens.spacing.md }]}>
            Who Received
          </Text>
          <View style={styles.chipRow}>
            {participants.map((p, idx) => (
              <Chip
                key={p.id}
                label={p.label}
                selected={toId === p.id}
                testID={`settle-to-${idx}`}
                onPress={() => setToId(p.id)}
              />
            ))}
          </View>
        </Card>

        <Card>
          <Input
            label="Note"
            value={note}
            onChangeText={setNote}
            placeholder="Cash, bank transfer, e-Transfer..."
            testID="settle-note-input"
          />
        </Card>

        {errorMsg ? (
          <Text style={[styles.error, { color: colors.negative }]} testID="settle-error-text">
            {errorMsg}
          </Text>
        ) : null}

        <Button
          label="Record Settlement"
          disabled={busy}
          testID="save-settlement-btn"
          onPress={() => void handleSave()}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
    marginBottom: tokens.spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  error: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
});
