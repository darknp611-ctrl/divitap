import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LedgerEntry } from '@divitap/core';
import { searchCurrencies, SUPPORTED_CURRENCIES } from '@divitap/core';
import { Button, Card, Chip, Input, pickOne, SearchPick, tokens, useTheme, type FromTo } from '@divitap/ui';
import { ScreenHeader } from '../components/ScreenHeader';
import { t } from '../i18n';
import type { AppDataSnapshot } from '../types/navigation';
import { createUuidV4, formatMinorPlain, parseMajorToMinor } from '../utils/formatting';
import { CURRENCY_OPTIONS } from '../utils/money';

export interface SettleUpScreenProps {
  data: AppDataSnapshot;
  /** Where the settlement is recorded; without it, directly between two people. */
  groupId?: string;
  /** Set: only you and this friend, with a direction to choose. */
  friendId?: string;
  initialFromId?: string;
  initialToId?: string;
  suggestedAmountMinor?: number;
  initialCurrency?: string;
  onSaveSettlement: (entry: LedgerEntry) => Promise<void>;
  onBack: () => void;
}

const CURRENCIES = SUPPORTED_CURRENCIES.map((code) => ({ code, label: CURRENCY_OPTIONS.find((c) => c.code === code)?.label ?? code }));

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
  const me = data.currentUserId;
  const friend = friendId ? data.friends.find((f) => f.id === friendId) : undefined;
  const place = groupId ? data.groups.find((g) => g.id === groupId)?.name : undefined;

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
    if (!groupId) {
      for (const f of data.friends) list.push({ id: f.id, label: f.displayName });
    }
    return list;
  }, [data.authEmail, data.currentUserId, data.currentUserName, data.friends, data.groupMembers, groupId]);

  const [pair, setPair] = useState<FromTo>(() => {
    const from = initialFromId ?? me;
    const others = participants.filter((p) => p.id !== from);
    return { from, to: initialToId ?? (others.length === 1 ? others[0].id : null) };
  });
  const theyPaid = pair.from !== me;
  const setTheyPaid = (next: boolean) => {
    if (next !== theyPaid) setPair({ from: pair.to, to: pair.from });
  };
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
    if (!pair.from || !pair.to) {
      setErrorMsg(t(data.locale, 'settlePickBoth'));
      return;
    }
    if (pair.from === pair.to) {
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
        friendLinkId: groupId ? null : friendId ?? null,
        createdBy: data.currentUserId,
        amountMinor,
        currency,
        exchangeRateMicros: 1_000_000,
        baseCurrency: currency,
        splitType: 'exact',
        payers: [{ participantId: pair.from, paidMinor: amountMinor }],
        splits: [{ participantId: pair.to, shareMinor: amountMinor }],
        description: note.trim() || 'Settlement payment',
        version: 1,
        createdAtMs: Date.now(),
      };
      await onSaveSettlement(entry);
      onBack();
    } catch {
      // The app already said that saving failed; what was typed stays.
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="settle-up-screen">
      <ScreenHeader
        title="Settle Up"
        subtitle={place ? t(data.locale, 'settleInPlace').replace('{place}', () => place) : 'Record-only partial or full settlement'}
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Card>
          <Input
            label="Amount"
            value={amountText}
            onChangeText={setAmountText}
            placeholder="0.00"
            keyboardType="decimal-pad"
            testID="settle-amount-input"
          />
          <SearchPick
            label="Currency"
            placeholder={t(data.locale, 'pickSearch')}
            emptyText={t(data.locale, 'pickNoMatch')}
            selected={{ id: currency, label: currency }}
            search={(q) => searchCurrencies(CURRENCIES, q).map((c) => ({ id: c.code, label: c.code }))}
            onPick={setCurrency}
            testID="settle-currency"
          />
          {friend ? (
            <>
              <Text style={[styles.label, { color: colors.textMuted }]}>{t(data.locale, 'settleWhichWay')}</Text>
              <View style={styles.chipRow}>
                <Chip
                  label={t(data.locale, 'settleIPaid').replace('{name}', () => friend.displayName)}
                  selected={!theyPaid}
                  testID="settle-i-paid"
                  onPress={() => setTheyPaid(false)}
                />
                <Chip
                  label={t(data.locale, 'settlePaidMe').replace('{name}', () => friend.displayName)}
                  selected={theyPaid}
                  testID="settle-they-paid"
                  onPress={() => setTheyPaid(true)}
                />
              </View>
            </>
          ) : (
            (['from', 'to'] as const).map((side) => (
              <SearchPick
                key={side}
                label={side === 'from' ? 'Who Paid' : 'Who Received'}
                placeholder={t(data.locale, 'pickSearch')}
                emptyText={t(data.locale, 'pickNoMatch')}
                selected={participants.find((p) => p.id === pair[side]) ?? null}
                search={(q) => participants.filter((p) => p.label.toLowerCase().includes(q.trim().toLowerCase()))}
                onPick={(id) => setPair((now) => pickOne(now, side, id))}
                alwaysShow
                testID={`settle-${side}`}
              />
            ))
          )}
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
