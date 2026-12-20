import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Bell, CircleDollarSign, Globe, Palette, Shield, User, Watch } from 'lucide-react-native';
import { buildReportPacket, DEFAULT_WALLET_ALLOWLIST, SUPPORTED_CURRENCIES, type OutboxMutation } from '@divitap/core';
import appConfig from '../../app.json';
import { getLastErrorId, getRecentLogs } from '../observability';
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
} from '@divitap/ui';
import { LOCALES, t, type AppLocale } from '../i18n';
import type { AppDataSnapshot, Route } from '../types/navigation';
import { SettingsSection } from '../components/SettingsSection';
import { ProfileCard } from '../components/settings/ProfileCard';
import { ThemePicker } from '../components/settings/ThemePicker';

const SECTIONS = ['capture', 'digest', 'theme', 'currency', 'language', 'privacy'] as const;
type SectionId = (typeof SECTIONS)[number];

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
  /** Debug builds only: fill Personal with three months of sample income and spending. */
  onLoadDemoData?: () => Promise<number>;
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
  onLoadDemoData,
  onNavigate,
}: SettingsScreenProps) {
  const { colors, mode, setMode } = useTheme();
  const [exportPreview, setExportPreview] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [policyVisible, setPolicyVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const reportPacket = () => {
    const c = Platform.constants as { Brand?: string; Model?: string; Release?: string; osVersion?: string };
    return buildReportPacket({
      errorId: getLastErrorId() ?? undefined,
      appVersion: appConfig.expo.version,
      build: String(appConfig.expo.android.versionCode),
      deviceModel: [c.Brand, c.Model].filter(Boolean).join(' ') || Platform.OS,
      osVersion: `${Platform.OS} ${c.Release ?? c.osVersion ?? String(Platform.Version)}`,
      logLines: getRecentLogs(),
    });
  };
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<ReadonlySet<SectionId>>(new Set());
  const allOpen = openSections.size === SECTIONS.length;
  const toggleSection = (id: SectionId) =>
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const sectionProps = (id: SectionId) => ({
    open: openSections.has(id),
    onToggle: () => toggleSection(id),
  });

  const canOpenPlayground = __DEV__ || data.isDebugBuild;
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
      <View style={styles.titleRow}>
        <Text style={[styles.screenTitle, { color: colors.text }]}>
          {t(data.locale, 'navSettings')}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setOpenSections(allOpen ? new Set() : new Set(SECTIONS))}
          testID={allOpen ? 'settings-collapse-all-btn' : 'settings-expand-all-btn'}
          style={({ pressed }) => [
            styles.expandBtn,
            { backgroundColor: colors.primarySoft, borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={[styles.expandText, { color: colors.primary }]}>
            {allOpen ? 'Collapse All' : 'Expand All'}
          </Text>
        </Pressable>
      </View>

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

      <ProfileCard
        name={data.authEmail ? data.currentUserName : t(data.locale, 'appName')}
        email={data.authEmail}
        captureOn={data.hasNotificationAccess}
        pendingOutbox={data.pendingOutboxCount}
        stats={[
          { label: 'Groups', value: data.groups.length },
          { label: 'Friends', value: data.friends.length },
          { label: 'Personal entries', value: data.personalEntries.length },
        ]}
      />

      <SettingsSection
        testID="settings-account-card"
        title="Account & Sync"
        subtitle={`${data.authEmail ? `Signed in: ${data.authEmail}` : 'Offline local-first mode'} • Outbox: ${data.pendingOutboxCount}`}
        icon={User}
        badge={data.authEmail ? 'Cloud' : 'Local'}
        open
      >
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
        <View style={styles.btnRow}>
          <View style={styles.rowBtn}>
            <Button
              label={data.authEmail ? 'Manage Account' : 'Sign In / Create'}
              variant="primary"
              testID="settings-auth-btn"
              onPress={() => onNavigate({ name: 'auth' })}
            />
          </View>
          <View style={styles.rowBtn}>
            <Button
              label="Sync Outbox Now"
              variant="secondary"
              testID="settings-sync-btn"
              onPress={() => void onSyncNow()}
            />
          </View>
        </View>
      </SettingsSection>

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

      <Card testID="settings-premium-card">
        <ListItem
          title="DiviTap Premium"
          subtitle="Compare Free and Premium"
          testID="settings-premium-row"
          onPress={() => onNavigate({ name: 'paywall' })}
          right={
            <Button
              label="View"
              variant="secondary"
              testID="settings-premium-btn"
              accessibilityLabel="Open DiviTap Premium"
              onPress={() => onNavigate({ name: 'paywall' })}
            />
          }
        />
      </Card>

      <SettingsSection
        testID="settings-capture-card"
        title="Payment Capture"
        subtitle={`Notification Access: ${data.hasNotificationAccess ? 'on' : 'off'} • ${KNOWN_WALLET_APPS.length} channels`}
        icon={Bell}
        badge={data.hasNotificationAccess ? 'On' : 'Off'}
        {...sectionProps('capture')}
      >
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
      </SettingsSection>

      <SettingsSection
        testID="settings-digest-card"
        title={t(data.locale, 'digestModeTitle')}
        subtitle="Quiet captures & watch quick actions"
        icon={Watch}
        tone="amber"
        badge={data.digestSettings.enabled ? 'Digest' : 'Instant'}
        {...sectionProps('digest')}
      >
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
      </SettingsSection>

      <SettingsSection
        testID="settings-theme-card"
        title="Appearance"
        subtitle="Theme mode & UI playground"
        icon={Palette}
        badge={mode}
        {...sectionProps('theme')}
      >
        <ThemePicker mode={mode} onChange={setMode} />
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
      </SettingsSection>

      <SettingsSection
        testID="settings-currency-card"
        title={t(data.locale, 'homeCurrencyTitle')}
        subtitle={t(data.locale, 'homeCurrencyHint')}
        icon={CircleDollarSign}
        badge={data.homeCurrency}
        {...sectionProps('currency')}
      >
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
      </SettingsSection>

      <SettingsSection
        testID="settings-language-card"
        title={t(data.locale, 'languageTitle')}
        subtitle="Interface display language"
        icon={Globe}
        badge={LOCALES.find((l) => l.code === data.locale)?.label}
        {...sectionProps('language')}
      >
        <View style={styles.chipRow}>
          {LOCALES.map((l) => (
            <Chip
              key={l.code}
              label={l.label}
              selected={data.locale === l.code}
              testID={`settings-lang-${l.code}`}
              onPress={() => void onChangeLocale(l.code)}
            />
          ))}
        </View>
      </SettingsSection>

      <SettingsSection
        testID="settings-privacy-card"
        title="Privacy & Data"
        subtitle="JSON export & local data reset"
        icon={Shield}
        tone="rose"
        {...sectionProps('privacy')}
      >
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
          <Button
            label="Report a bug"
            variant="secondary"
            testID="settings-report-bug-btn"
            onPress={() => setReportVisible(true)}
          />
          {data.isDebugBuild && onLoadDemoData ? (
            <Button
              label="Load 3 months of sample data"
              variant="secondary"
              testID="settings-load-demo-btn"
              onPress={() => {
                void onLoadDemoData().then((count) => setStatusMsg(`Loaded ${count} sample entries`));
              }}
            />
          ) : null}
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
      </SettingsSection>

      <BottomSheet
        visible={reportVisible}
        title="Report a bug"
        onClose={() => setReportVisible(false)}
        testID="report-bug-modal"
      >
        <Text style={[styles.body, { color: colors.textMuted }]}>
          This text has no amounts, merchants, emails or notification text. Share it, then attach a screenshot you checked yourself.
        </Text>
        <Text selectable style={[styles.mono, { color: colors.text }]} testID="report-bug-packet">
          {reportPacket()}
        </Text>
        <Button
          label="Share report"
          testID="report-bug-share-btn"
          onPress={() => void Share.share({ message: reportPacket() })}
        />
      </BottomSheet>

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
    paddingHorizontal: tokens.spacing.md + tokens.spacing.xs,
    paddingTop: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xxl,
    gap: tokens.spacing.sm + 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: tokens.spacing.xs,
  },
  screenTitle: {
    fontSize: tokens.typography.sizes.display,
    fontWeight: tokens.typography.weights.bold,
    letterSpacing: -0.5,
  },
  expandBtn: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md - 4,
    paddingVertical: tokens.spacing.xs + 2,
  },
  expandText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  btnRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.sm,
  },
  rowBtn: {
    flex: 1,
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
