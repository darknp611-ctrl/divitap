import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LedgerEntry } from '@divitap/core';
import { recordedId, searchCurrencies, SUPPORTED_CURRENCIES } from '@divitap/core';
import { Button, pickOne, SearchPick, tokens, useTheme, type FromTo } from '@divitap/ui';
import { AmountBox } from '../components/AmountBox';
import { bento, bentoBox, BentoTile } from '../components/BentoTile';
import { ScreenHeader } from '../components/ScreenHeader';
import { t } from '../i18n';
import type { AppDataSnapshot } from '../types/navigation';
import { createUuidV4, formatMinorPlain, parseMajorToMinor } from '../utils/formatting';
import { CURRENCY_OPTIONS } from '../utils/money';
import { useBackToClose } from '../utils/useBackToClose';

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
  const idOf = (person: string) =>
    recordedId(person, [...data.groupMembers, ...data.formerMembers].filter((m) => m.groupId === groupId), [initialFromId, initialToId]);
  const me = idOf(data.currentUserId);
  const place = groupId ? data.groups.find((g) => g.id === groupId)?.name : undefined;

  const participants: Array<{ id: string; label: string }> = [{ id: me, label: data.authEmail ? `${data.currentUserName} (You)` : 'You' }];
  const others = groupId
    ? data.groupMembers.filter((m) => m.groupId === groupId).map((m) => ({ id: idOf(m.userId ?? m.id), label: m.displayName }))
    : data.friends.filter((f) => !friendId || f.id === friendId).map((f) => ({ id: f.id, label: f.displayName }));
  for (const p of others) if (!participants.some((x) => x.id === p.id)) participants.push(p);

  const [pair, setPair] = useState<FromTo>(() => {
    const from = initialFromId ?? me;
    const rest = participants.filter((p) => p.id !== from);
    return { from, to: initialToId ?? (rest.length === 1 ? rest[0].id : null) };
  });
  const pickPerson = (side: 'from' | 'to', id: string) => {
    if (id === pair[side]) return;
    const next = pickOne(pair, side, id);
    // Between two people the other box can only be the other person.
    const other = participants.length === 2 ? participants.find((p) => p.id !== id)?.id ?? null : null;
    setPair({ from: next.from ?? other, to: next.to ?? other });
  };
  const [panel, setPanel] = useState<'currency' | 'from' | 'to' | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);
  const togglePanel = (next: 'currency' | 'from' | 'to') => setPanel((now) => (now === next ? null : next));
  useBackToClose(panel !== null, closePanel);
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
        <View style={bento.grid}>
          <View style={[styles.box, bentoBox(colors)]}>
            <Text style={[styles.label, { color: colors.textMuted }]}>{t(data.locale, 'bentoAmount')}</Text>
            <AmountBox currency={currency} value={amountText} onChangeText={setAmountText} label={t(data.locale, 'bentoAmount')} testID="settle-amount-input" />
          </View>
          <View style={bento.row}>
            <BentoTile label={t(data.locale, 'bentoCurrency')} value={currency} onPress={() => togglePanel('currency')} testID="settle-bento-currency" />
          </View>
          {panel === 'currency' ? (
            <View style={[styles.box, bentoBox(colors)]}>
              <SearchPick
                label={t(data.locale, 'bentoCurrency')}
                placeholder={t(data.locale, 'pickSearch')}
                emptyText={t(data.locale, 'pickNoMatch')}
                selected={{ id: currency, label: currency }}
                search={(q) => searchCurrencies(CURRENCIES, q).map((c) => ({ id: c.code, label: c.code }))}
                onPick={(code) => {
                  setCurrency(code);
                  closePanel();
                }}
                alwaysShow
                testID="settle-currency"
              />
            </View>
          ) : null}
          <View style={bento.row}>
            {(['from', 'to'] as const).map((side) => {
              const person = participants.find((p) => p.id === pair[side]);
              return (
                <BentoTile
                  key={side}
                  label={t(data.locale, side === 'from' ? 'settleWhoPaid' : 'settleWhoReceived')}
                  value={person ? (person.id === me ? 'You' : person.label) : t(data.locale, 'bentoChoose')}
                  muted={!person}
                  dot={Boolean(person) && side === 'from'}
                  onPress={() => togglePanel(side)}
                  testID={`settle-bento-${side}`}
                />
              );
            })}
          </View>
          {panel === 'from' || panel === 'to' ? (
            <View style={[styles.box, bentoBox(colors)]}>
              <SearchPick
                key={panel}
                label={t(data.locale, panel === 'from' ? 'settleWhoPaid' : 'settleWhoReceived')}
                placeholder={t(data.locale, 'pickSearch')}
                emptyText={t(data.locale, 'pickNoMatch')}
                selected={participants.find((p) => p.id === pair[panel]) ?? null}
                search={(q) => participants.filter((p) => p.label.toLowerCase().includes(q.trim().toLowerCase()))}
                onPick={(id) => {
                  pickPerson(panel, id);
                  closePanel();
                }}
                alwaysShow
                testID={`settle-${panel}`}
              />
            </View>
          ) : null}
          <View style={[styles.box, bentoBox(colors)]}>
            <Text style={[styles.label, { color: colors.textMuted }]}>{t(data.locale, 'settleNote')}</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Cash, bank transfer, e-Transfer..."
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={t(data.locale, 'settleNote')}
              style={[styles.note, { color: colors.text }]}
              testID="settle-note-input"
            />
          </View>
        </View>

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
    fontWeight: tokens.typography.weights.semibold,
  },
  box: {
    padding: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
  note: {
    fontSize: tokens.typography.sizes.body,
    paddingVertical: tokens.spacing.xs,
  },
  error: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
});
