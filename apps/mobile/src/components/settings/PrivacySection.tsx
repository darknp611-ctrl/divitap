import React, { useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { Shield } from 'lucide-react-native';
import { buildReportPacket } from '@divitap/core';
import { BottomSheet, Button, tokens, useTheme } from '@divitap/ui';
import appConfig from '../../../app.json';
import { getLastErrorId, getRecentLogs } from '../../observability';
import { t } from '../../i18n';
import type { AppDataSnapshot } from '../../types/navigation';
import { SettingsSection } from '../SettingsSection';

export interface PrivacySectionProps {
  data: AppDataSnapshot;
  open: boolean;
  onToggle: () => void;
  onExportData: () => Promise<string>;
  onDeleteAccount: () => Promise<void>;
  /** Debug builds only: fill Personal with three months of sample income and spending. */
  onLoadDemoData?: () => Promise<number>;
}

function reportPacket(): string {
  const c = Platform.constants as { Brand?: string; Model?: string; Release?: string; osVersion?: string };
  return buildReportPacket({
    errorId: getLastErrorId() ?? undefined,
    appVersion: appConfig.expo.version,
    build: String(appConfig.expo.android.versionCode),
    deviceModel: [c.Brand, c.Model].filter(Boolean).join(' ') || Platform.OS,
    osVersion: `${Platform.OS} ${c.Release ?? c.osVersion ?? String(Platform.Version)}`,
    logLines: getRecentLogs(),
  });
}

/** Privacy & Data: policy, export, bug report, sample data (debug) and delete, plus their sheets. */
export function PrivacySection({ data, open, onToggle, onExportData, onDeleteAccount, onLoadDemoData }: PrivacySectionProps) {
  const { colors } = useTheme();
  const [exportPreview, setExportPreview] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [policyVisible, setPolicyVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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
    <>
      <SettingsSection
        testID="settings-privacy-card"
        title="Privacy & Data"
        subtitle="JSON export & local data reset"
        icon={Shield}
        tone="rose"
        open={open}
        onToggle={onToggle}
      >
        <View style={styles.btnStack}>
          <Button
            label={t(data.locale, 'viewPrivacyPolicyBtn')}
            variant="secondary"
            testID="settings-privacy-policy-btn"
            onPress={() => setPolicyVisible(true)}
          />
          <Button label={t(data.locale, 'exportDataBtn')} variant="secondary" testID="settings-export-btn" onPress={() => void handleExport()} />
          <Button label="Report a bug" variant="secondary" testID="settings-report-bug-btn" onPress={() => setReportVisible(true)} />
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
            <Button label={t(data.locale, 'deleteAccountBtn')} variant="ghost" testID="settings-delete-btn" onPress={() => setConfirmDelete(true)} />
          ) : (
            <Button label="Confirm Delete Private Data" testID="settings-confirm-delete-btn" onPress={() => void handleDelete()} />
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

      <BottomSheet visible={reportVisible} title="Report a bug" onClose={() => setReportVisible(false)} testID="report-bug-modal">
        <Text style={[styles.body, { color: colors.textMuted }]}>
          This text has no amounts, merchants, emails or notification text. Share it, then attach a screenshot you checked yourself.
        </Text>
        <Text selectable style={[styles.mono, { color: colors.text }]} testID="report-bug-packet">
          {reportPacket()}
        </Text>
        <Button label="Share report" testID="report-bug-share-btn" onPress={() => void Share.share({ message: reportPacket() })} />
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
    </>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: tokens.typography.sizes.body, marginBottom: tokens.spacing.xs },
  btnStack: { gap: tokens.spacing.sm, marginTop: tokens.spacing.sm },
  mono: { fontSize: tokens.typography.sizes.caption, marginTop: tokens.spacing.sm },
});
