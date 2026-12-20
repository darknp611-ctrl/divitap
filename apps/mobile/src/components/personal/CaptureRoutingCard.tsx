import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { currencyExponent, formatMinorUnits, groupThousands, type CaptureRecord } from '@divitap/core';
import { Button, Card, Chip, tokens, type, useTheme } from '@divitap/ui';
import type { LocalPersonalSpace } from '../../data/localDb';

/** "Where each payment goes": captures the user marked personal, waiting for a profile. Nothing is filed until Confirm. */
export function CaptureRoutingCard({
  captures,
  spaces,
  onConfirm,
}: {
  captures: readonly CaptureRecord[];
  spaces: readonly LocalPersonalSpace[];
  onConfirm: (capture: CaptureRecord, spaceId: string) => Promise<void>;
}) {
  const { colors } = useTheme();
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  if (captures.length === 0) return null;

  return (
    <Card testID="personal-routing-card">
      <Text style={[type.titleMd, { color: colors.text }]}>Where each payment goes</Text>
      {captures.map((c, i) => {
        const spaceId = picked[c.id];
        const chosen = spaces.find((s) => s.id === spaceId);
        return (
          <View key={c.id} style={styles.row} testID={`personal-route-row-${i}`}>
            <Text style={[type.bodyMd, { color: colors.text }]}>
              {`${c.merchant} · ${c.currency} ${groupThousands(formatMinorUnits(c.amountMinor, currencyExponent(c.currency)))}`}
            </Text>
            <Button
              label={chosen ? chosen.name : 'Choose profile'}
              variant="secondary"
              testID={`personal-route-select-${i}`}
              onPress={() => setOpenId(openId === c.id ? null : c.id)}
            />
            {openId === c.id ? (
              <View style={styles.chips}>
                {spaces.map((s, j) => (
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
  row: { gap: tokens.spacing.sm, marginTop: tokens.spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
});
