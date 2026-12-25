import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Bell } from 'lucide-react-native';
import { DEFAULT_WALLET_ALLOWLIST } from '@divitap/core';
import { Button, Toggle, tokens } from '@divitap/ui';
import { t, useT } from '../../i18n';
import type { AppDataSnapshot, Route } from '../../types/navigation';
import { SettingsSection } from '../SettingsSection';

export const KNOWN_WALLET_APPS: ReadonlyArray<{ readonly pkg: string; readonly label: string }> = [
  { pkg: 'com.samsung.android.spay', label: 'Samsung Wallet' },
  { pkg: 'com.google.android.apps.walletnfcrel', label: 'Google Wallet' },
  { pkg: 'com.google.android.gms', label: 'Google Wallet (Play Services pay channel)' },
  { pkg: 'com.scotiabank.banking', label: 'Scotiabank' },
  { pkg: 'com.rbc.mobile.android', label: 'RBC Mobile' },
  { pkg: 'com.paypal.android.p2pmobile', label: 'PayPal' },
  { pkg: 'com.chase.sig.android', label: 'Chase Mobile' },
  { pkg: 'net.bnpparibas.mescomptes', label: 'BNP Paribas' },
];

export interface CaptureSectionProps {
  data: AppDataSnapshot;
  open: boolean;
  onToggle: () => void;
  onToggleAllowlistPkg: (pkg: string, enabled: boolean) => Promise<void>;
  onToggleTestPkg: (enabled: boolean) => void;
  onNavigate: (route: Route) => void;
}

/** Payment Capture: access state, permission screens and the allowlist of wallet/bank channels. */
export function CaptureSection({ data, open, onToggle, onToggleAllowlistPkg, onToggleTestPkg, onNavigate }: CaptureSectionProps) {
  const tr = useT();
  const allowSet = new Set(data.allowlist.length > 0 ? data.allowlist : Array.from(DEFAULT_WALLET_ALLOWLIST));
  const customAllowedPackages = Array.from(allowSet).filter((pkg) => !KNOWN_WALLET_APPS.some((k) => k.pkg === pkg));
  return (
    <SettingsSection
      testID="settings-capture-card"
      title={tr('uiPaymentCapture')}
      subtitle={tr('uiNotificationAccess01Channels', data.hasNotificationAccess ? tr('uiOn') : tr('uiOff'), KNOWN_WALLET_APPS.length)}
      icon={Bell}
      badge={data.hasNotificationAccess ? tr('uiOnV2') : tr('uiOffV2')}
      open={open}
      onToggle={onToggle}
    >
      <View style={styles.btnStack}>
        <Button
          label={tr('uiCapturePrivacyPermissions')}
          variant="secondary"
          testID="settings-onboarding-btn"
          onPress={() => onNavigate({ name: 'captureOnboarding' })}
        />
        <Button
          label={t(data.locale, 'openCaptureHealthBtn')}
          variant="secondary"
          testID="settings-capture-health-btn"
          onPress={() => onNavigate({ name: 'captureHealth' })}
        />
      </View>
      <View style={styles.allowlistWrap}>
        {KNOWN_WALLET_APPS.map((app, idx) => (
          <Toggle
            key={app.pkg}
            label={app.label}
            description={app.pkg}
            value={allowSet.has(app.pkg)}
            testID={`settings-allowlist-${idx}`}
            onValueChange={(next) => void onToggleAllowlistPkg(app.pkg, next)}
          />
        ))}
        {customAllowedPackages.map((pkg, idx) => (
          <Toggle
            key={pkg}
            label={pkg}
            description={tr('uiAddedFromNotificationDebugLog')}
            value={true}
            testID={`settings-custom-allowlist-${idx}`}
            onValueChange={(next) => void onToggleAllowlistPkg(pkg, next)}
          />
        ))}
        {data.isDebugBuild ? (
          <Toggle
            label="Debug Shell Allowlist (adb)"
            description="Debug builds only"
            value={data.testPkgAllowed}
            testID="settings-debug-allowlist-toggle"
            onValueChange={onToggleTestPkg}
          />
        ) : null}
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  btnStack: { gap: tokens.spacing.sm, marginTop: tokens.spacing.sm },
  allowlistWrap: { gap: tokens.spacing.sm, marginTop: tokens.spacing.md },
});
