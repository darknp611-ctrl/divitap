import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { parseTotalOnlyReceiptText, type ParsedCapture } from '@divitap/core';
import { Button, Card, Input, tokens, useTheme } from '@divitap/ui';
import { ScreenHeader } from '../components/ScreenHeader';
import { t, useT } from '../i18n';
import { divitapCapture } from '../native/divitapCapture';
import type { AppDataSnapshot } from '../types/navigation';
import { formatMinorPlain } from '../utils/formatting';

export interface ReceiptScanScreenProps {
  data: AppDataSnapshot;
  onQueueParsedCapture: (parsed: ParsedCapture) => Promise<void>;
  onRefreshCaptures?: () => Promise<void>;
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

/** Premium: reads the total from a receipt photo or text and puts the payment in the Item box. */
export function ReceiptScanScreen({ data, onQueueParsedCapture, onRefreshCaptures, onBack }: ReceiptScanScreenProps) {
  const tr = useT();
  const { colors } = useTheme();
  const [receiptText, setReceiptText] = useState('');
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    <View style={styles.root} testID="receipt-scan-screen">
      <ScreenHeader title={tr('uiScanReceipt')} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.container}>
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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: tokens.spacing.lg, gap: tokens.spacing.md },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.xs,
  },
  spacer: { height: tokens.spacing.sm },
  actionsRow: { flexDirection: 'row', gap: tokens.spacing.sm },
  flexBtn: { flex: 1 },
  status: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
    marginTop: tokens.spacing.sm,
  },
});
