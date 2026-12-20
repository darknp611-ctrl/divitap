import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LIMITS, showAdSlot, type Feature, type Resource } from '@divitap/core';
import { Banner, Button, Card, tokens, useTheme } from '@divitap/ui';
import { AdSlot } from '../components/AdSlot';
import { ScreenHeader } from '../components/ScreenHeader';
import { featureName, gateMessage, resourceNoun, type GateKey } from '../entitlements/usage';
import type { Entitlements } from '../entitlements/useEntitlements';

export interface PaywallScreenProps {
  entitlements: Entitlements;
  /** The action that was blocked, if the user arrived from a lockout. */
  reason?: GateKey;
  onClose: () => void;
}

const ROWS: readonly Resource[] = ['captureNotifications', 'manualEntries', 'personalProfiles'];
const FEATURES: readonly Feature[] = ['chartView', 'receiptScan', 'advancedReport'];
const limitText = (n: number | null) => (n === null ? 'Unlimited' : String(n));

export function PaywallScreen({ entitlements, reason, onClose }: PaywallScreenProps) {
  const { colors } = useTheme();
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const premium = entitlements.tier === 'premium';

  const run = async (action: 'upgrade' | 'restore') => {
    setBusy(true);
    try {
      setStatus(await entitlements[action]());
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="paywall-screen">
      <ScrollView contentContainerStyle={styles.container}>
        <ScreenHeader title="DiviTap Premium" onBack={onClose} />

        {reason && !premium ? (
          <Banner tone="warning" title={gateMessage(reason, entitlements.tier)} testID="paywall-reason" />
        ) : null}
        <AdSlot visible={showAdSlot(entitlements.tier, entitlements.usage)} />

        <Card testID="paywall-compare-card">
          <View style={[styles.row, styles.headRow]}>
            <Text style={[styles.cellLabel, styles.head, { color: colors.textMuted }]}> </Text>
            <Text style={[styles.cell, styles.head, { color: colors.textMuted }]}>Free</Text>
            <Text style={[styles.cell, styles.head, { color: colors.primary }]}>Premium</Text>
          </View>
          {ROWS.map((r) => (
            <View key={r} style={[styles.row, { borderTopColor: colors.border }]} testID={`paywall-row-${r}`}>
              <Text style={[styles.cellLabel, { color: colors.text }]}>{capitalize(resourceNoun(r))}</Text>
              <Text style={[styles.cell, { color: colors.text }]}>{limitText(LIMITS.free[r])}</Text>
              <Text style={[styles.cell, { color: colors.primary }]}>{limitText(LIMITS.premium[r])}</Text>
            </View>
          ))}
          {FEATURES.map((f) => (
            <View key={f} style={[styles.row, { borderTopColor: colors.border }]} testID={`paywall-feature-${f}`}>
              <Text style={[styles.cellLabel, { color: colors.text }]}>{featureName(f)}</Text>
              <Text style={[styles.cell, { color: colors.textMuted }]}>No</Text>
              <Text style={[styles.cell, { color: colors.primary }]}>Yes</Text>
            </View>
          ))}
          <Text style={[styles.note, { color: colors.textMuted }]}>
            Limits count per calendar month (profiles: in total). Reaching a limit only stops new items;
            nothing you already added is removed. Receipt scan and Advanced report are coming soon.
          </Text>
        </Card>

        {status ? (
          <Banner tone={status.ok ? 'success' : 'info'} title={status.message} testID="paywall-status" />
        ) : null}

        {premium ? (
          <Banner tone="success" title="You are on DiviTap Premium." testID="paywall-premium-active" />
        ) : (
          <Button
            label="Upgrade"
            testID="paywall-upgrade-btn"
            accessibilityLabel="Upgrade to DiviTap Premium"
            disabled={busy}
            onPress={() => void run('upgrade')}
          />
        )}
        <Button
          label="Restore purchases"
          variant="secondary"
          testID="paywall-restore-btn"
          accessibilityLabel="Restore purchases"
          disabled={busy}
          onPress={() => void run('restore')}
        />
        <Button
          label="Close"
          variant="ghost"
          testID="paywall-close-btn"
          accessibilityLabel="Close"
          onPress={onClose}
        />
      </ScrollView>
    </View>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: tokens.spacing.lg, gap: tokens.spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: tokens.spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  headRow: { borderTopWidth: 0 },
  head: { fontWeight: tokens.typography.weights.semibold },
  cellLabel: { flex: 2, fontSize: tokens.typography.sizes.body },
  cell: { flex: 1, textAlign: 'center', fontSize: tokens.typography.sizes.body },
  note: { fontSize: tokens.typography.sizes.caption, marginTop: tokens.spacing.sm },
});
