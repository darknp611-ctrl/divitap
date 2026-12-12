import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { DEFAULT_WALLET_ALLOWLIST, SUPPORTED_CURRENCIES, type OutboxMutation } from '@juvaru/core';
import {
  Banner,
  BottomSheet,
  Button,
  Card,
  Chip,
  ListItem,
  Toggle,
  tokens,
  useTheme,
  type ThemeMode,
} from '@juvaru/ui';
import { t, type AppLocale } from '../i18n';
import type { AppDataSnapshot, Route } from '../types/navigation';

function conflictLabel(data: AppDataSnapshot, item: OutboxMutation): string {
  const fill = (key: 'conflictGroup' | 'conflictMember' | 'conflictFriend', name: string) =>
    t(data.locale, key).replace('{name}', name);
  if (item.entityType === 'group_update')
    return fill('conflictGroup', data.groups.find((g) => g.id === item.entityId)?.name ?? '');
  if (item.entityType === 'group_member_update')
    return fill('conflictMember', data.groupMembers.find((m) => m.id === item.entityId)?.displayName ?? '');
  return fill('conflictFriend', data.friends.find((f) => f.id === item.entityId)?.displayName ?? '');
}

export interface SettingsScreenProps {
  data: AppDataSnapshot;
  onToggleAllowlistPkg: (pkg: string, enabled: boolean) => Promise<void>;
  onToggleTestPkg: (enabled: boolean) => void;
  onSyncNow: () => Promise<void>;
  onResolveConflict: (item: OutboxMutation, choice: 'mine' | 'theirs') => Promise<void>;
  onRetryFailed: (id: string) => Promise<void>;
  /** The session expired without the user signing out (Design 4). */
  signedOutNotice?: boolean;
  onExportData: () => Promise<string>;
  onDeleteAccount: () => Promise<void>;
  onChangeLocale: (locale: AppLocale) => Promise<void>;
  onChangeHomeCurrency: (currency: string) => Promise<void>;
  onToggleDigestMode: (enabled: boolean) => Promise<void>;
  onNavigate: (route: Route) => void;
}

const KNOWN_WALLET_APPS: ReadonlyArray<{ readonly pkg: string; readonly label: string }> = [
  { pkg: 'com.samsung.android.spay', label: 'Samsung Wallet' },
  { pkg: 'com.google.android.apps.walletnfcrel', label: 'Google Wallet' },
  { pkg: 'com.google.android.gms', label: 'Google Wallet (Play Services pay channel)' },
  { pkg: 'com.scotiabank.banking', label: 'Scotiabank' },
  { pkg: 'com.rbc.mobile.android', label: 'RBC Mobile' },
  { pkg: 'com.paypal.android.p2pmobile', label: 'PayPal' },
  { pkg: 'com.chase.sig.android', label: 'Chase Mobile' },
  { pkg: 'net.bnpparibas.mescomptes', label: 'BNP Paribas' },
];

export function SettingsScreen({
  data,
  onToggleAllowlistPkg,
  onToggleTestPkg,
  onSyncNow,
  onResolveConflict,
  onRetryFailed,
  signedOutNotice = false,
  onExportData,
  onDeleteAccount,
  onChangeLocale,
  onChangeHomeCurrency,
  onToggleDigestMode,
  onNavigate,
}: SettingsScreenProps) {
  const { colors, mode, setMode } = useTheme();
  const [exportPreview, setExportPreview] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [policyVisible, setPolicyVisible] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const canOpenPlayground = __DEV__ || data.isDebugBuild;
  const themeModes: ThemeMode[] = ['light', 'dark', 'system'];
  const allowSet = new Set(
    data.allowlist.length > 0 ? data.allowlist : Array.from(DEFAULT_WALLET_ALLOWLIST)
  );
  const customAllowedPackages = Array.from(allowSet).filter(
    (pkg) => !KNOWN_WALLET_APPS.some((k) => k.pkg === pkg)
  );

  const handleExport = async () => {
    const json = await onExportData();
    setExportPreview(json.slice(0, 500));
  };

  const handleDelete = async () => {
    await onDeleteAccount();
    setConfirmDelete(false);
    setStatusMsg('Private personal spaces deleted and local profile anonymized.');
  };

  return (
    <ScrollView contentContainerStyle={styles.container} testID="settings-screen">
      <Text style={[styles.screenTitle, { color: colors.text }]}>
        {t(data.locale, 'navSettings')}
      </Text>

      {data.identityState === 'other-account' ? (
        <Banner
          tone="warning"
          title={t(data.locale, 'identityOtherAccountTitle')}
          message={t(data.locale, 'identityOtherAccountMessage')}
          testID="settings-other-account-banner"
        />
      ) : null}

      {signedOutNotice ? (
        <Banner tone="warning" title={t(data.locale, 'signedOutNotice')} testID="settings-signed-out-banner" />
      ) : null}

      <Card testID="settings-account-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Account & Sync</Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          {data.authEmail ? `Signed in: ${data.authEmail}` : 'Offline local-first mode'}
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Pending outbox: {data.pendingOutboxCount} | Conflicts: {data.conflictOutboxCount}
        </Text>
        {data.lastSync ? (
          <Text
            style={[styles.body, { color: data.lastSync.ok ? colors.textMuted : colors.negative }]}
            testID="settings-last-sync"
          >
            {data.lastSync.ok
              ? t(data.locale, 'syncLastOk').replace('{time}', new Date(data.lastSync.atMs).toLocaleString())
              : t(data.locale, 'syncLastFailed').replace('{error}', data.lastSync.error ?? '')}
          </Text>
        ) : null}
        {data.failedItems.map((item, idx) => (
          <ListItem
            key={item.id}
            title={t(data.locale, 'syncFailedItem')}
            subtitle={item.lastError ?? undefined}
            testID={`sync-failed-item-${idx}`}
            right={
              <Button
                label={t(data.locale, 'syncTryAgain')}
                variant="ghost"
                testID={`sync-failed-retry-${idx}`}
                onPress={() => void onRetryFailed(item.id)}
              />
            }
          />
        ))}
        <View style={styles.btnStack}>
          <Button
            label={data.authEmail ? 'Manage Account' : 'Sign In / Create Account'}
            variant="secondary"
            testID="settings-auth-btn"
            onPress={() => onNavigate({ name: 'auth' })}
          />
          <Button
            label="Sync Outbox Now"
            variant="secondary"
            testID="settings-sync-btn"
            onPress={() => void onSyncNow()}
          />
        </View>
      </Card>

      {data.conflictItems.length > 0 ? (
        <Card testID="settings-conflicts-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t(data.locale, 'conflictsTitle')}</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>{t(data.locale, 'conflictsHint')}</Text>
          {data.conflictItems.map((item, idx) => (
            <ListItem
              key={item.id}
              title={conflictLabel(data, item)}
              testID={`conflict-item-${idx}`}
              right={
                <View style={styles.btnStack}>
                  <Button
                    label={t(data.locale, 'conflictKeepMine')}
                    variant="secondary"
                    testID={`conflict-keep-mine-${idx}`}
                    onPress={() => void onResolveConflict(item, 'mine')}
                  />
                  <Button
                    label={t(data.locale, 'conflictUseTheirs')}
                    variant="ghost"
                    testID={`conflict-use-theirs-${idx}`}
                    onPress={() => void onResolveConflict(item, 'theirs')}
                  />
                </View>
              }
            />
          ))}
        </Card>
      ) : null}

      <Card testID="settings-capture-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Payment Capture</Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Notification Access: {data.hasNotificationAccess ? 'on' : 'off'}
        </Text>
        <View style={styles.btnStack}>
          <Button
            label="Capture Privacy & Permissions"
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
              description="Added from notification debug log"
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
      </Card>

      <Card testID="settings-digest-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          {t(data.locale, 'digestModeTitle')}
        </Text>
        <Toggle
          label={t(data.locale, 'digestModeToggle')}
          description={t(data.locale, 'wearTagHint')}
          value={data.digestSettings.enabled}
          testID="settings-digest-toggle"
          onValueChange={(next) => void onToggleDigestMode(next)}
        />
        <Text style={[styles.body, { color: colors.textMuted }]} testID="settings-digest-status">
          {data.digestSettings.enabled
            ? `Daily Digest ON (${String(data.digestSettings.hour).padStart(2, '0')}:00 local batch)`
            : 'Immediate capture prompts + Wear OS quick actions active'}
        </Text>
      </Card>

      <Card testID="settings-theme-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Appearance</Text>
        <View style={styles.chipRow}>
          {themeModes.map((m) => (
            <Chip
              key={m}
              label={`Theme: ${m}`}
              selected={mode === m}
              testID={`settings-theme-${m}`}
              onPress={() => setMode(m)}
            />
          ))}
        </View>
        {canOpenPlayground ? (
          <View style={styles.btnStack}>
            <Button
              label="Open Design Playground"
              variant="secondary"
              testID="settings-playground-btn"
              onPress={() => onNavigate({ name: 'playground' })}
            />
          </View>
        ) : null}
      </Card>

      <Card testID="settings-currency-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          {t(data.locale, 'homeCurrencyTitle')}
        </Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          {t(data.locale, 'homeCurrencyHint')}
        </Text>
        <View style={styles.chipRow}>
          {SUPPORTED_CURRENCIES.map((cur) => (
            <Chip
              key={cur}
              label={cur}
              selected={data.homeCurrency === cur}
              testID={`settings-currency-${cur}`}
              onPress={() => void onChangeHomeCurrency(cur)}
            />
          ))}
        </View>
      </Card>

      <Card testID="settings-language-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          {t(data.locale, 'languageTitle')}
        </Text>
        <View style={styles.chipRow}>
          <Chip
            label="English (EN)"
            selected={data.locale === 'en'}
            testID="settings-lang-en"
            onPress={() => void onChangeLocale('en')}
          />
          <Chip
            label="Français (FR)"
            selected={data.locale === 'fr'}
            testID="settings-lang-fr"
            onPress={() => void onChangeLocale('fr')}
          />
        </View>
      </Card>

      <Card testID="settings-privacy-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Privacy & Data</Text>
        <View style={styles.btnStack}>
          <Button
            label={t(data.locale, 'viewPrivacyPolicyBtn')}
            variant="secondary"
            testID="settings-privacy-policy-btn"
            onPress={() => setPolicyVisible(true)}
          />
          <Button
            label={t(data.locale, 'exportDataBtn')}
            variant="secondary"
            testID="settings-export-btn"
            onPress={() => void handleExport()}
          />
          {!confirmDelete ? (
            <Button
              label={t(data.locale, 'deleteAccountBtn')}
              variant="ghost"
              testID="settings-delete-btn"
              onPress={() => setConfirmDelete(true)}
            />
          ) : (
            <Button
              label="Confirm Delete Private Data"
              testID="settings-confirm-delete-btn"
              onPress={() => void handleDelete()}
            />
          )}
        </View>
        {exportPreview ? (
          <Text style={[styles.mono, { color: colors.textMuted }]} testID="settings-export-preview">
            {exportPreview}
          </Text>
        ) : null}
        {statusMsg ? (
          <Text style={[styles.body, { color: colors.positive }]} testID="settings-status-text">
            {statusMsg}
          </Text>
        ) : null}
      </Card>

      <BottomSheet
        visible={policyVisible}
        title={t(data.locale, 'privacyPolicyTitle')}
        onClose={() => setPolicyVisible(false)}
        testID="privacy-policy-modal"
      >
        <Text style={[styles.body, { color: colors.text }]} testID="privacy-policy-body">
          {t(data.locale, 'privacyPolicySummary')}
        </Text>
      </BottomSheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  screenTitle: {
    fontSize: tokens.typography.sizes.display,
    fontWeight: tokens.typography.weights.bold,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.xs,
  },
  body: {
    fontSize: tokens.typography.sizes.body,
    marginBottom: tokens.spacing.xs,
  },
  btnStack: {
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.sm,
  },
  allowlistWrap: {
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.md,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  mono: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.sm,
  },
});
