import React, { useMemo } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  evaluateCaptureHealth,
  IOS_SHORTCUT_TEMPLATES,
} from '@divitap/core';
import { Button, Card, Chip, EmptyState, ListItem, tokens, useTheme } from '@divitap/ui';
import { ScreenHeader } from '../components/ScreenHeader';
import { t, useT } from '../i18n';
import type { AppDataSnapshot } from '../types/navigation';

export interface CaptureHealthScreenProps {
  data: AppDataSnapshot;
  onToggleAllowlistPkg: (pkg: string, enabled: boolean) => Promise<void>;
  onClearDebugLogs: () => Promise<void>;
  onOpenSystemSettings: () => void;
  onBack: () => void;
}

export function CaptureHealthScreen({
  data,
  onToggleAllowlistPkg,
  onClearDebugLogs,
  onOpenSystemSettings,
  onBack,
}: CaptureHealthScreenProps) {
  const tr = useT();
  const { colors } = useTheme();
  const allowSet = useMemo(() => new Set(data.allowlist), [data.allowlist]);

  const activePlatform: 'ios' | 'android' = Platform.OS === 'ios' ? 'ios' : 'android';
  const health = useMemo(
    () =>
      evaluateCaptureHealth({
        platform: activePlatform,
        hasNotificationAccess: data.hasNotificationAccess,
        allowlistCount: data.allowlist.length,
        signedConfigVersion: data.signedConfigVersion,
        shortcutsConfigured: data.hasNotificationAccess,
        captures: data.captures,
      }),
    [activePlatform, data.allowlist.length, data.captures, data.hasNotificationAccess, data.signedConfigVersion]
  );

  return (
    <View style={styles.root} testID="capture-health-screen">
      <ScreenHeader
        title={t(data.locale, 'captureHealthTitle')}
        subtitle={`${health.platform.toUpperCase()} • ${health.status.toUpperCase()}`}
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={styles.container}>
        <Card testID="capture-health-summary-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'captureHealthTitle')}
          </Text>
          <Text style={[styles.body, { color: colors.textMuted }]} testID="capture-health-honest-note">
            {health.honestNote}
          </Text>
          <ListItem
            title={tr('uiCapturedUnreviewedConfirmed')}
            testID="capture-health-counts-row"
            right={
              <Text style={[styles.metric, { color: colors.text }]}>
                {`${health.totalCaptured} / ${health.unreviewedCount} / ${health.confirmedCount}`}
              </Text>
            }
          />
          <ListItem
            title={tr('uiSignedParserConfigVersion')}
            testID="capture-health-config-row"
            right={
              <Text style={[styles.metric, { color: colors.text }]}>
                {`v${health.signedConfigVersion}`}
              </Text>
            }
          />
          <ListItem
            title={tr('uiChannelsAndroidIosReceipt')}
            right={
              <Text style={[styles.metric, { color: colors.text }]}>
                {`${health.androidChannelCount} / ${health.iosChannelCount}`}
              </Text>
            }
          />
        </Card>

        <Card testID="ios-guided-setup-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'iosGuidedSetupTitle')}
          </Text>
          <View style={styles.chipRow}>
            <Chip
              label="AppIntent: RecordDiviTapPaymentIntent"
              selected
              testID="ios-intent-chip"
            />
            <Chip label="WidgetKit + Action Button" selected={false} />
          </View>
          {IOS_SHORTCUT_TEMPLATES.map((tpl, idx) => (
            <ListItem
              key={tpl.id}
              title={t(data.locale, tpl.titleKey)}
              subtitle={`${t(data.locale, tpl.descKey)} (${tpl.deepLinkUrl})`}
              testID={`ios-template-item-${idx}`}
            />
          ))}
          <View style={styles.spacer} />
          <Button
            label={
              Platform.OS === 'ios'
                ? tr('uiOpenAppleShortcuts')
                : tr('uiOpenSystemCaptureSettings')
            }
            variant="secondary"
            testID="capture-health-open-settings-btn"
            onPress={onOpenSystemSettings}
          />
        </Card>

        <Card testID="capture-debug-log-card">
          <View style={styles.debugHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t(data.locale, 'debugLogTitle')} ({data.debugLogs.length})
            </Text>
            <Button
              label={t(data.locale, 'debugClearBtn')}
              variant="ghost"
              testID="debug-log-clear-btn"
              onPress={() => void onClearDebugLogs()}
            />
          </View>
          {data.debugLogs.length === 0 ? (
            <EmptyState
              title={tr('uiNoLoggedAlertsYet')}
              description={t(data.locale, 'debugLogEmpty')}
              testID="debug-log-empty"
            />
          ) : (
            data.debugLogs.map((log, idx) => {
              const isAllowed = allowSet.has(log.packageName);
              const timeStr = new Date(log.timestampMs).toLocaleTimeString();
              return (
                <ListItem
                  key={log.id}
                  title={`${log.outcome} • ${log.packageName}`}
                  subtitle={`${timeStr}${log.channelId ? ` [${log.channelId}]` : ''} • ${log.reason} • ${log.summary}`}
                  testID={`debug-log-item-${idx}`}
                  right={
                    <Button
                      label={
                        isAllowed
                          ? t(data.locale, 'debugBlockPkgBtn')
                          : t(data.locale, 'debugAllowPkgBtn')
                      }
                      variant="secondary"
                      testID={`debug-log-toggle-${idx}`}
                      onPress={() => void onToggleAllowlistPkg(log.packageName, !isAllowed)}
                    />
                  }
                />
              );
            })
          )}
        </Card>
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
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.xs,
  },
  body: {
    fontSize: tokens.typography.sizes.body,
    marginBottom: tokens.spacing.sm,
  },
  metric: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    marginBottom: tokens.spacing.sm,
  },
  spacer: {
    height: tokens.spacing.sm,
  },
  debugHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
});
