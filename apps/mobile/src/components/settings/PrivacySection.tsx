import React, { useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { Directory } from 'expo-file-system';
import { Shield } from 'lucide-react-native';
import { buildReportPacket, localDay } from '@divitap/core';
import { BottomSheet, Button, Toggle, tokens, type, useTheme } from '@divitap/ui';
import appConfig from '../../../app.json';
import { version } from '../../../package.json';
import { getLastErrorId, getRecentLogs, reportError } from '../../observability';
import { t } from '../../i18n';
import type { AppDataSnapshot } from '../../types/navigation';
import { useAppLock } from '../AppLock';
import { SettingsSection } from '../SettingsSection';

export interface PrivacySectionProps {
  data: AppDataSnapshot;
  open: boolean;
  onToggle: () => void;
  onExportData: () => Promise<string>;
  onDeleteAccount: () => Promise<void>;
  onOpenImport: () => void;
}

const HELP = [
  ['helpCaptureQ', 'helpCaptureA'],
  ['helpInviteQ', 'helpInviteA'],
  ['helpFixQ', 'helpFixA'],
  ['helpPhoneQ', 'helpPhoneA'],
] as const;

function reportPacket(): string {
  const c = Platform.constants as { Brand?: string; Model?: string; Release?: string; osVersion?: string };
  return buildReportPacket({
    errorId: getLastErrorId() ?? undefined,
    appVersion: version,
    build: String(appConfig.expo.android.versionCode),
    deviceModel: [c.Brand, c.Model].filter(Boolean).join(' ') || Platform.OS,
    osVersion: `${Platform.OS} ${c.Release ?? c.osVersion ?? String(Platform.Version)}`,
    logLines: getRecentLogs(),
  });
}

/** Privacy & Data: policy, export, import, bug report, help and delete, plus their sheets. */
export function PrivacySection({ data, open, onToggle, onExportData, onDeleteAccount, onOpenImport }: PrivacySectionProps) {
  const { colors } = useTheme();
  const [exportJson, setExportJson] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [policyVisible, setPolicyVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [helpVisible, setHelpVisible] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const lock = useAppLock();
  const [lockNote, setLockNote] = useState(false);
  const handleLock = async (on: boolean) => {
    try {
      setLockNote((await lock.change(on)) === 'no-screen-lock');
    } catch (err) {
      reportError(err, 'app-lock');
    }
  };

  const handleExport = async () => {
    setStatusMsg(null);
    try {
      setExportJson(await onExportData());
    } catch (err) {
      reportError(err, 'export-data');
      setStatusMsg('Could not read your data. Please try again.');
    }
  };

  // A file, not shared text: Android cuts off or refuses shared text of about 1 MB.
  const handleSaveExport = async () => {
    if (!exportJson) return;
    setStatusMsg(null);
    let folder: Directory;
    try {
      folder = await Directory.pickDirectoryAsync();
    } catch {
      return; // the folder picker was closed
    }
    try {
      const file = folder.createFile(`divitap-export-${localDay(Date.now())}.json`, 'application/json');
      await file.write(exportJson);
      setStatusMsg('All your data is saved in the folder you chose. The file is not encrypted.');
    } catch (err) {
      reportError(err, 'save-export');
      setStatusMsg('Could not save the file there. Choose another folder.');
    }
  };

  const handleDelete = async () => {
    try {
      await onDeleteAccount();
      setConfirmDelete(false);
      setExportJson(null);
      setStatusMsg('Private personal spaces deleted and local profile anonymized.');
    } catch (err) {
      reportError(err, 'delete-account');
      setStatusMsg('Nothing was deleted on this phone, because your account could not be deleted. Check your connection and try again.');
    }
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
        <Toggle
          label={t(data.locale, 'lockToggle')}
          description={t(data.locale, lockNote ? 'lockNoPin' : 'lockHint')}
          value={lock.on}
          onValueChange={(on) => void handleLock(on)}
          testID="settings-app-lock-toggle"
        />
        <View style={styles.btnStack}>
          <Button
            label={t(data.locale, 'viewPrivacyPolicyBtn')}
            variant="secondary"
            testID="settings-privacy-policy-btn"
            onPress={() => setPolicyVisible(true)}
          />
          <Button label={t(data.locale, 'exportDataBtn')} variant="secondary" testID="settings-export-btn" onPress={() => void handleExport()} />
          <Button label={t(data.locale, 'reportBugBtn')} variant="secondary" testID="settings-report-bug-btn" onPress={() => setReportVisible(true)} />
          <Button label={t(data.locale, 'importDataBtn')} variant="secondary" testID="settings-import-btn" onPress={onOpenImport} />
          <Button label={t(data.locale, 'needHelpBtn')} variant="secondary" testID="settings-help-btn" onPress={() => setHelpVisible(true)} />
          {!confirmDelete ? (
            <Button label={t(data.locale, 'deleteAccountBtn')} variant="ghost" testID="settings-delete-btn" onPress={() => setConfirmDelete(true)} />
          ) : (
            <Button label="Confirm Delete Private Data" testID="settings-confirm-delete-btn" onPress={() => void handleDelete()} />
          )}
        </View>
        {exportJson ? (
          <>
            <Button label="Save full export to a file" testID="settings-export-save-btn" onPress={() => void handleSaveExport()} />
            <Text style={[styles.mono, { color: colors.textMuted }]} testID="settings-export-preview">
              {`${exportJson.slice(0, 500)}\n... (first 500 of ${exportJson.length} characters)`}
            </Text>
          </>
        ) : null}
        {statusMsg ? (
          <Text style={[styles.body, { color: colors.positive }]} testID="settings-status-text">
            {statusMsg}
          </Text>
        ) : null}
      </SettingsSection>

      <BottomSheet visible={reportVisible} title={t(data.locale, 'reportBugBtn')} onClose={() => setReportVisible(false)} testID="report-bug-modal">
        <Text style={[styles.body, { color: colors.textMuted }]}>
          This text has no amounts, merchants, emails or notification text. Share it, then attach a screenshot you checked yourself.
        </Text>
        <Text selectable style={[styles.mono, { color: colors.text }]} testID="report-bug-packet">
          {reportPacket()}
        </Text>
        <Button label="Share report" testID="report-bug-share-btn" onPress={() => void Share.share({ message: reportPacket() })} />
      </BottomSheet>

      <BottomSheet visible={helpVisible} title={t(data.locale, 'needHelpBtn')} onClose={() => setHelpVisible(false)} testID="help-modal">
        {HELP.map(([question, answer]) => (
          <View key={question} style={styles.answer}>
            <Text style={[type.titleMd, { color: colors.text }]}>{t(data.locale, question)}</Text>
            <Text style={[styles.body, { color: colors.textMuted }]}>{t(data.locale, answer)}</Text>
          </View>
        ))}
        <Button
          label={t(data.locale, 'reportBugBtn')}
          variant="secondary"
          testID="help-report-bug-btn"
          onPress={() => {
            setHelpVisible(false);
            setReportVisible(true);
          }}
        />
      </BottomSheet>

      <BottomSheet
        visible={policyVisible}
        title={t(data.locale, 'privacyPolicyTitle')}
        onClose={() => setPolicyVisible(false)}
        testID="privacy-policy-modal"
      >
        <Text style={[styles.body, { color: colors.text }]} testID="privacy-policy-body">
          {`${t(data.locale, 'privacyPolicySummary')}\n\n${t(data.locale, 'privacyPolicyAccount')}`}
        </Text>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  answer: { gap: tokens.spacing.xs },
  body: { fontSize: tokens.typography.sizes.body, marginBottom: tokens.spacing.xs },
  btnStack: { gap: tokens.spacing.sm, marginTop: tokens.spacing.sm },
  mono: { fontSize: tokens.typography.sizes.caption, marginTop: tokens.spacing.sm },
});
