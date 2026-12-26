import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { canRouteTo, type PersonalEntryKind } from '@divitap/core';
import { Amount, Button, Card, Chip, tokens, type, useTheme } from '@divitap/ui';
import type { LocalPersonalSpace } from '../../data/localDb';
import { plainSymbol } from '../../utils/money';
import { useT } from '../../i18n';

export interface RoutableItem {
  readonly id: string;
  readonly source: 'capture' | 'manual';
  readonly merchant: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly category: string;
  readonly kind?: PersonalEntryKind;
  readonly dateLabel: string;
  readonly createdAtMs: number;
  readonly monthKey: string;
}

/** Captured Payments · Route to Profile. Items wait here (no profile) until Confirm; routed items are not editable (history is append-only). */
export function CaptureRoutingCard({
  items,
  spaces,
  onConfirm,
}: {
  items: readonly RoutableItem[];
  spaces: readonly LocalPersonalSpace[];
  onConfirm: (item: RoutableItem, spaceId: string) => Promise<void>;
}) {
  const tr = useT();
  const { colors } = useTheme();
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  return (
    <Card testID="personal-routing-card">
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={[type.titleMd, { color: colors.text }]}>{tr('uiCapturedPayments')}</Text>
          <Text style={[type.bodySm, { color: colors.textMuted }]}>{tr('uiEachOneWaitsHereUntilYou')}</Text>
        </View>
        <View style={[styles.chip, { backgroundColor: items.length === 0 ? colors.primaryContainer : colors.pendingContainer }]}>
          <Text style={[type.labelSm, { color: items.length === 0 ? colors.primary : colors.pending }]} testID="personal-review-count">
            {items.length === 0 ? tr('uiAllRouted') : tr('ui0ToRoute', items.length)}
          </Text>
        </View>
      </View>
      {items.map((c, i) => {
        const spaceId = picked[c.id];
        const chosen = spaces.find((s) => s.id === spaceId);
        return (
          <View key={c.id} style={[styles.row, { borderColor: colors.border }]} testID={`personal-route-row-${i}`}>
            <View style={styles.top}>
              <View style={styles.flex}>
                <Text style={[type.bodyMd, { color: colors.text }]}>{c.merchant}</Text>
                <Text style={[type.bodySm, { color: colors.textMuted }]}>{`${c.dateLabel} · ${c.category}`}</Text>
              </View>
              <Amount
                amountMinor={c.amountMinor}
                currency={c.currency}
                symbol={plainSymbol(c.currency)}
                direction={c.kind === 'income' ? 'owed' : 'owe'}
                color={c.kind === 'income' ? undefined : colors.text}
                label={c.kind === 'income' ? tr('flowEarned') : tr('flowSpent')}
              />
            </View>
            <Button label={chosen ? chosen.name : tr('uiChooseProfile')} variant="secondary" testID={`personal-route-select-${i}`} onPress={() => setOpenId(openId === c.id ? null : c.id)} />
            {openId === c.id ? (
              <View style={styles.chips}>
                {spaces.filter((sp) => canRouteTo(sp, c)).map((s, j) => (
                  <Chip
                    key={s.id}
                    label={s.name}
                    selected={spaceId === s.id}
                    testID={`personal-route-option-${i}-${j}`}
                    onPress={() => {
                      setPicked((p) => ({ ...p, [c.id]: s.id }));
                      setOpenId(null);
                    }}
                  />
                ))}
              </View>
            ) : null}
            <Button
              label={tr('uiConfirm')}
              disabled={!spaceId || busyId === c.id}
              testID={`personal-route-confirm-${i}`}
              onPress={async () => {
                setBusyId(c.id);
                try {
                  await onConfirm(c, spaceId);
                } finally {
                  setBusyId(null);
                }
              }}
            />
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: tokens.spacing.sm },
  flex: { flex: 1 },
  chip: { paddingHorizontal: tokens.spacing.sm, paddingVertical: tokens.spacing.xs, borderRadius: tokens.radius.pill },
  row: { gap: tokens.spacing.sm, marginTop: tokens.spacing.md, paddingTop: tokens.spacing.md, borderTopWidth: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: tokens.spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
});
