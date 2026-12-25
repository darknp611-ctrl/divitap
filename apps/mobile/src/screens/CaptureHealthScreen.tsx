import React, { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  evaluateCaptureHealth,
  IOS_SHORTCUT_TEMPLATES,
  parseTotalOnlyReceiptText,
  type ParsedCapture,
} from '@divitap/core';
import { Button, Card, Chip, EmptyState, Input, ListItem, tokens, useTheme } from '@divitap/ui';
import { ScreenHeader } from '../components/ScreenHeader';
import { t, useT } from '../i18n';
import { divitapCapture } from '../native/divitapCapture';
import type { AppDataSnapshot } from '../types/navigation';
import { formatMinorPlain } from '../utils/formatting';

export interface CaptureHealthScreenProps {
  data: AppDataSnapshot;
  onQueueParsedCapture: (parsed: ParsedCapture) => Promise<void>;
  onToggleAllowlistPkg: (pkg: string, enabled: boolean) => Promise<void>;
  onClearDebugLogs: () => Promise<void>;
  onRefreshCaptures?: () => Promise<void>;
  onOpenSystemSettings: () => void;
  onBack: () => void;
}

const SAMPLE_RECEIPT_TEXT = [
  'BLUE BOTTLE COFFEE',
  '123 Market St',
  'Latte               $6.50',
  'Croissant           $5.25',
  'Subtotal           $11.75',
  'Tax                 $1.00',
  'TOTAL              $12.75',
  'Visa ending in 4242',
].join('\n');

export function CaptureHealthScreen({
  data,
  onQueueParsedCapture,
  onToggleAllowlistPkg,
  onClearDebugLogs,
  onRefreshCaptures,
  onOpenSystemSettings,
  onBack,
}: CaptureHealthScreenProps) {
  const tr = useT();
  const { colors } = useTheme();
  const [receiptText, setReceiptText] = useState('');
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const allowSet = useMemo(() => new Set(data.allowlist), [data.allowlist]);

  const handlePhotoOcr = async (source: 'camera' | 'gallery') => {
    setScanError(null);
    setScanStatus(null);
    setBusy(true);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setScanError(tr('uiCameraPermissionIsRequiredToPhotograph'));
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setScanError(tr('uiPhotoLibraryPermissionIsRequiredTo'));
          return;
        }
      }

      const picked =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ quality: 0.7 })
          : await ImagePicker.launchImageLibraryAsync({ quality: 0.7 });

      if (picked.canceled || picked.assets.length === 0) return;

      const assetUri = picked.assets[0].uri;
      const res = await divitapCapture.scanReceiptImageUri(assetUri);
      if (res.ok && res.merchant) {
        if (onRefreshCaptures) await onRefreshCaptures();
        setScanStatus(
          `${res.merchant} • ${res.currency ?? data.homeCurrency} ${formatMinorPlain(
            res.amountMinor ?? 0,
            res.currency ?? data.homeCurrency
          )} — ${t(data.locale, 'receiptScanSuccess')}`
        );
      } else {
        setScanError(tr('uiCouldNotExtractReceiptTotal0', res.reason ?? tr('uiNoTotalMatched')));
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : tr('uiReceiptOcrFailed'));
    } finally {
      setBusy(false);
    }
  };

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

  const handleExtractTotalOnly = async () => {
    setScanError(null);
    setScanStatus(null);
    const raw = receiptText;
    // Raw receipt text is cleared immediately after parsing and never persisted.
    setReceiptText('');

    if (!raw.trim()) {
      setScanError(tr('uiPasteOrLoadReceiptTextFirst'));
      return;
    }

    setBusy(true);
    try {
      if (Platform.OS === 'android' && divitapCapture.isAvailable()) {
        const nativeRes = divitapCapture.scanReceiptTextTotalOnly(raw);
        if (nativeRes.ok && nativeRes.amountMinor && nativeRes.currency && nativeRes.merchant) {
          if (onRefreshCaptures) {
            await onRefreshCaptures();
          }
          setScanStatus(
            `${nativeRes.merchant} • ${nativeRes.currency} ${formatMinorPlain(
              nativeRes.amountMinor,
              nativeRes.currency
            )} — ${t(data.locale, 'receiptScanSuccess')}`
          );
          return;
        }
      }

      const parsed = parseTotalOnlyReceiptText(raw, {
        sourcePackage: 'receipt_total_scan',
        timestampMs: Date.now(),
      });
      if (!parsed.ok) {
        setScanError(
          parsed.reason === 'empty_text'
            ? tr('uiPasteOrLoadReceiptTextFirst')
            : tr('uiNoPositiveReceiptTotalFound')
        );
        return;
      }

      await onQueueParsedCapture(parsed.capture);
      setScanStatus(
        `${parsed.capture.merchant} • ${parsed.capture.currency} ${formatMinorPlain(
          parsed.capture.amountMinor,
          parsed.capture.currency
        )} — ${t(data.locale, 'receiptScanSuccess')}`
      );
    } finally {
      setBusy(false);
    }
  };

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

        <Card testID="receipt-total-scan-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t(data.locale, 'receiptTotalScanTitle')}
          </Text>
          <View style={styles.actionsRow}>
            <Button
              label={t(data.locale, 'scanReceiptCameraBtn')}
              variant="secondary"
              style={styles.flexBtn}
              disabled={busy}
              testID="receipt-camera-ocr-btn"
              onPress={() => void handlePhotoOcr('camera')}
            />
            <Button
              label={t(data.locale, 'scanReceiptGalleryBtn')}
              variant="secondary"
              style={styles.flexBtn}
              disabled={busy}
              testID="receipt-gallery-ocr-btn"
              onPress={() => void handlePhotoOcr('gallery')}
            />
          </View>
          <View style={styles.spacer} />
          <Input
            label={tr('uiReceiptShareSheetTextDiscardedImmediately')}
            value={receiptText}
            onChangeText={setReceiptText}
            placeholder={tr('uiPasteReceiptTextOrTapLoad')}
            multiline
            numberOfLines={4}
            testID="receipt-text-input"
          />
          <View style={styles.actionsRow}>
            <Button
              label={t(data.locale, 'receiptLoadSampleBtn')}
              variant="secondary"
              style={styles.flexBtn}
              testID="receipt-load-sample-btn"
              onPress={() => {
                setReceiptText(SAMPLE_RECEIPT_TEXT);
                setScanError(null);
                setScanStatus(null);
              }}
            />
            <Button
              label={t(data.locale, 'receiptScanBtn')}
              style={styles.flexBtn}
              disabled={busy || !receiptText.trim()}
              testID="receipt-scan-btn"
              onPress={() => void handleExtractTotalOnly()}
            />
          </View>
          {scanStatus ? (
            <Text style={[styles.status, { color: colors.positive }]} testID="receipt-scan-status">
              {scanStatus}
            </Text>
          ) : null}
          {scanError ? (
            <Text style={[styles.status, { color: colors.negative }]} testID="receipt-scan-error">
              {scanError}
            </Text>
          ) : null}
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
  actionsRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  debugHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
  status: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
    marginTop: tokens.spacing.sm,
  },
});
