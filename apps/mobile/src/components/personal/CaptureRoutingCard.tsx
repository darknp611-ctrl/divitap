import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, Chip, tokens, type, useTheme } from '@divitap/ui';
import type { LocalPersonalSpace } from '../../data/localDb';
import { money } from './money';

export interface RoutableItem {
  readonly id: string;
  readonly source: 'capture' | 'manual';
  readonly merchant: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly category: string;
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
  const { colors } = useTheme();
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  return (
    <Card testID="personal-routing-card">
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={[type.titleMd, { color: colors.text }]}>Captured Payments · Route to Profile</Text>
          <Text style={[type.bodySm, { color: colors.textMuted }]}>Captured items wait here until you pick a profile</Text>
        </View>
        <View style={[styles.chip, { backgroundColor: items.length === 0 ? colors.primaryContainer : colors.pendingContainer }]}>
          <Text style={[type.labelSm, { color: items.length === 0 ? colors.primary : colors.pending }]} testID="personal-review-count">
            {items.length === 0 ? 'All routed' : `${items.length} to route`}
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
              <Text style={[type.monoSm, { color: colors.text }]}>{money(c.amountMinor, c.currency)}</Text>
            </View>
            <Button label={chosen ? chosen.name : 'Choose profile'} variant="secondary" testID={`personal-route-select-${i}`} onPress={() => setOpenId(openId === c.id ? null : c.id)} />
            {openId === c.id ? (
              <View style={styles.chips}>
                {spaces.filter((sp) => sp.currency === c.currency).map((s, j) => (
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
              label="Confirm"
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
