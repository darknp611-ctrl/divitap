import React, { useContext, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LIMITS, showAdSlot, type Feature, type Resource } from '@divitap/core';
import { Banner, Button, Card, tokens, useTheme } from '@divitap/ui';
import { AdSlot } from '../components/AdSlot';
import { ScreenHeader } from '../components/ScreenHeader';
import { featureName, gateMessage, resourceNoun, type GateKey } from '../entitlements/usage';
import type { Entitlements } from '../entitlements/useEntitlements';
import { LocaleContext, useT, type TranslationKey } from '../i18n';

export interface PaywallScreenProps {
  entitlements: Entitlements;
  /** The action that was blocked, if the user arrived from a lockout. */
  reason?: GateKey;
  onClose: () => void;
}

const ROWS: readonly Resource[] = ['captureNotifications', 'manualEntries', 'personalProfiles'];
const FEATURES: readonly Feature[] = ['chartView', 'receiptScan', 'advancedReport'];

export function PaywallScreen({ entitlements, reason, onClose }: PaywallScreenProps) {
  const tr = useT();
  const locale = useContext(LocaleContext);
  const { colors } = useTheme();
  const [status, setStatus] = useState<{ ok: boolean; message: TranslationKey } | null>(null);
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
          <Banner tone="warning" title={gateMessage(reason, entitlements.tier, locale)} testID="paywall-reason" />
        ) : null}
        <AdSlot visible={showAdSlot(entitlements.tier, entitlements.usage)} />

        <Card testID="paywall-compare-card">
          <View style={[styles.row, styles.headRow]}>
            <Text style={[styles.cellLabel, styles.head, { color: colors.textMuted }]}> </Text>
            <Text style={[styles.cell, styles.head, { color: colors.textMuted }]}>{tr('uiFree')}</Text>
            <Text style={[styles.cell, styles.head, { color: colors.primary }]}>{tr('uiPremium')}</Text>
          </View>
          {ROWS.map((r) => (
            <View key={r} style={[styles.row, { borderTopColor: colors.border }]} testID={`paywall-row-${r}`}>
              <Text style={[styles.cellLabel, { color: colors.text }]}>{capitalize(tr(resourceNoun(r)))}</Text>
              <Text style={[styles.cell, { color: colors.text }]}>{LIMITS.free[r] ?? tr('planUnlimited')}</Text>
              <Text style={[styles.cell, { color: colors.primary }]}>{LIMITS.premium[r] ?? tr('planUnlimited')}</Text>
            </View>
          ))}
          {FEATURES.map((f) => (
            <View key={f} style={[styles.row, { borderTopColor: colors.border }]} testID={`paywall-feature-${f}`}>
              <Text style={[styles.cellLabel, { color: colors.text }]}>{tr(featureName(f))}</Text>
              <Text style={[styles.cell, { color: colors.textMuted }]}>{tr('uiNo')}</Text>
              <Text style={[styles.cell, { color: colors.primary }]}>{tr('uiYes')}</Text>
            </View>
          ))}
          <Text style={[styles.note, { color: colors.textMuted }]}>{tr('uiLimitsCountPerCalendarMonthProfiles')}</Text>
        </Card>

        {status ? (
          <Banner tone={status.ok ? 'success' : 'info'} title={tr(status.message)} testID="paywall-status" />
        ) : null}

        {premium ? (
          <Banner tone="success" title={tr('uiYouAreOnDivitapPremium')} testID="paywall-premium-active" />
        ) : (
          <Button
            label={tr('uiUpgrade')}
            testID="paywall-upgrade-btn"
            accessibilityLabel={tr('uiUpgradeToDivitapPremium')}
            disabled={busy}
            onPress={() => void run('upgrade')}
          />
        )}
        <Button
          label={tr('uiRestorePurchases')}
          variant="secondary"
          testID="paywall-restore-btn"
          accessibilityLabel={tr('uiRestorePurchases')}
          disabled={busy}
          onPress={() => void run('restore')}
        />
        <Button
          label={tr('uiClose')}
          variant="ghost"
          testID="paywall-close-btn"
          accessibilityLabel={tr('uiClose')}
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
