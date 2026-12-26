import React, { useState } from 'react';
import { LayoutAnimation, Platform, ScrollView, StyleSheet, Text, UIManager, View } from 'react-native';
import { CircleDollarSign, Globe, Palette, Watch } from 'lucide-react-native';
import { SUPPORTED_CURRENCIES, type OutboxMutation } from '@divitap/core';
import { Banner, Button, Card, Chip, ListItem, Toggle, tokens, useTheme } from '@divitap/ui';
import { LOCALES, t, type AppLocale, useT } from '../i18n';
import type { ProfileChange } from '../data/repository';
import type { AppDataSnapshot, Route } from '../types/navigation';
import { SettingsSection } from '../components/SettingsSection';
import { AccountSyncSection } from '../components/settings/AccountSyncSection';
import { CaptureSection } from '../components/settings/CaptureSection';
import { PrivacySection } from '../components/settings/PrivacySection';
import { ProfileCard } from '../components/settings/ProfileCard';
import { ProfileEditSheet } from '../components/settings/ProfileEditSheet';
import { SettingsHeader } from '../components/settings/SettingsHeader';
import { ThemePicker } from '../components/settings/ThemePicker';
import {
  allSectionsOpen,
  signInShortcutLabel,
  toggleAllSections,
  toggleSectionId,
  type SectionId,
} from '../components/settings/sections';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export interface SettingsScreenProps {
  data: AppDataSnapshot;
  onToggleAllowlistPkg: (pkg: string, enabled: boolean) => Promise<void>;
  onToggleTestPkg: (enabled: boolean) => void;
  onSyncNow: () => Promise<void>;
  onTogglePersonalSync: (on: boolean) => Promise<void>;
  onResolveConflict: (item: OutboxMutation, choice: 'mine' | 'theirs') => Promise<void>;
  onRetryFailed: (id: string) => Promise<void>;
  /** The session expired without the user signing out (Design 4). */
  signedOutNotice?: boolean;
  onExportData: () => Promise<string>;
  onDeleteAccount: () => Promise<void>;
  onChangeLocale: (locale: AppLocale) => Promise<void>;
  onChangeHomeCurrency: (currency: string) => Promise<void>;
  onToggleDigestMode: (enabled: boolean) => Promise<void>;
  onSaveProfile: (change: ProfileChange) => Promise<void>;
  onNavigate: (route: Route) => void;
}

export function SettingsScreen({
  data,
  onToggleAllowlistPkg,
  onToggleTestPkg,
  onSyncNow,
  onTogglePersonalSync,
  onResolveConflict,
  onRetryFailed,
  signedOutNotice = false,
  onExportData,
  onDeleteAccount,
  onChangeLocale,
  onChangeHomeCurrency,
  onToggleDigestMode,
  onSaveProfile,
  onNavigate,
}: SettingsScreenProps) {
  const tr = useT();
  const { colors, mode, setMode, reduceMotion } = useTheme();
  const [openSections, setOpenSections] = useState<ReadonlySet<SectionId>>(new Set());
  const [editingProfile, setEditingProfile] = useState(false);
  const allOpen = allSectionsOpen(openSections);
  const update = (next: (prev: ReadonlySet<SectionId>) => ReadonlySet<SectionId>) => {
    if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenSections(next);
  };
  const sectionProps = (id: SectionId) => ({
    open: openSections.has(id),
    onToggle: () => update((prev) => toggleSectionId(prev, id)),
  });

  const canOpenPlayground = __DEV__ || data.isDebugBuild;

  return (
    <ScrollView contentContainerStyle={styles.container} testID="settings-screen">
      <SettingsHeader
        title={t(data.locale, 'navSettings')}
        signInLabel={signInShortcutLabel(!!data.authEmail, data.currentUserName, tr('welcomeSignInBtn'))}
        allOpen={allOpen}
        onSignIn={() => onNavigate({ name: 'auth' })}
        onToggleAll={() => update(toggleAllSections)}
      />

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
        picture={data.profile.picture}
        onEdit={data.authEmail ? () => setEditingProfile(true) : undefined}
        editLabel={t(data.locale, 'profileEditTitle')}
        captureOn={data.hasNotificationAccess}
        pendingOutbox={data.pendingOutboxCount}
        stats={[
          { label: tr('navGroups'), value: data.groups.length },
          { label: tr('navFriends'), value: data.friends.length },
          { label: tr('uiPersonalEntries'), value: data.personalEntries.length },
        ]}
      />

      <AccountSyncSection
        data={data}
        onSyncNow={onSyncNow}
        onTogglePersonalSync={onTogglePersonalSync}
        onResolveConflict={onResolveConflict}
        onRetryFailed={onRetryFailed}
        onNavigate={onNavigate}
      />

      <Card testID="settings-premium-card">
        <ListItem
          title="DiviTap Premium"
          subtitle={tr('uiCompareFreeAndPremium')}
          testID="settings-premium-row"
          onPress={() => onNavigate({ name: 'paywall' })}
          right={
            <Button
              label={tr('uiView')}
              variant="secondary"
              testID="settings-premium-btn"
              accessibilityLabel={tr('uiOpenDivitapPremium')}
              onPress={() => onNavigate({ name: 'paywall' })}
            />
          }
        />
      </Card>

      <CaptureSection
        data={data}
        {...sectionProps('capture')}
        onToggleAllowlistPkg={onToggleAllowlistPkg}
        onToggleTestPkg={onToggleTestPkg}
        onNavigate={onNavigate}
      />

      <Card testID="settings-grouped-card">
        <SettingsSection
          bare
          testID="settings-digest-card"
          title={t(data.locale, 'digestModeTitle')}
          subtitle={tr('uiQuietCapturesWatchQuickActions')}
          icon={Watch}
          tone="amber"
          badge={data.digestSettings.enabled ? tr('uiDigest') : tr('uiInstant')}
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
              ? tr('uiDailyDigestOn000Local', String(data.digestSettings.hour).padStart(2, '0'))
              : tr('uiImmediateCapturePromptsWearOsQuick')}
          </Text>
        </SettingsSection>

        <View style={[styles.divider, { borderColor: colors.border }]} />

        <SettingsSection
          bare
          testID="settings-theme-card"
          title={tr('uiAppearance')}
          subtitle={tr('uiThemeModeUiPlayground')}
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

        <View style={[styles.divider, { borderColor: colors.border }]} />

        <SettingsSection
          bare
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

        <View style={[styles.divider, { borderColor: colors.border }]} />

        <SettingsSection
          bare
          testID="settings-language-card"
          title={t(data.locale, 'languageTitle')}
          subtitle={tr('uiInterfaceDisplayLanguage')}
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
      </Card>

      <PrivacySection
        data={data}
        {...sectionProps('privacy')}
        onExportData={onExportData}
        onDeleteAccount={onDeleteAccount}
        onOpenImport={() => onNavigate({ name: 'importData' })}
      />

      {editingProfile && data.authEmail ? (
        <ProfileEditSheet data={data} onSave={onSaveProfile} onClose={() => setEditingProfile(false)} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: tokens.spacing.md + tokens.spacing.xs,
    paddingTop: tokens.spacing.lg,
    paddingBottom: tokens.layout.bottomBarSpace,
    gap: tokens.spacing.sm + 4,
  },
  body: {
    fontSize: tokens.typography.sizes.body,
    marginBottom: tokens.spacing.xs,
  },
  btnStack: {
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginVertical: tokens.spacing.xs,
  },
});
