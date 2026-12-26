import React, { useState } from 'react';
import { PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';
import { Button, Card, Chip, Toggle, tokens, type, useTheme } from '@divitap/ui';
import { ScreenHeader } from '../components/ScreenHeader';
import { t, type AppLocale, useT } from '../i18n';

export interface CaptureOnboardingScreenProps {
  locale: AppLocale;
  hasNotificationAccess: boolean;
  isBatteryExempt: boolean;
  canDrawOverlays: boolean;
  consentGranted: boolean;
  onSaveConsent: (granted: boolean) => Promise<void>;
  onOpenSystemSettings: () => void;
  onOpenAppDetailsSettings: () => void;
  onRequestBatteryExemption: () => void;
  onOpenOverlaySettings: () => void;
  onBack: () => void;
}

export function CaptureOnboardingScreen({
  locale,
  hasNotificationAccess,
  isBatteryExempt,
  canDrawOverlays,
  consentGranted,
  onSaveConsent,
  onOpenSystemSettings,
  onOpenAppDetailsSettings,
  onRequestBatteryExemption,
  onOpenOverlaySettings,
  onBack,
}: CaptureOnboardingScreenProps) {
  const tr = useT();
  const { colors } = useTheme();
  const [acknowledged, setAcknowledged] = useState(consentGranted);
  const [popupGranted, setPopupGranted] = useState<boolean | null>(null);

  const handleToggle = async (next: boolean) => {
    setAcknowledged(next);
    await onSaveConsent(next);
  };

  const handleRequestPostNotifications = async () => {
    if (Platform.OS !== 'android') {
      setPopupGranted(true);
      return;
    }
    try {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      );
      setPopupGranted(result === PermissionsAndroid.RESULTS.GRANTED);
    } catch {
      onOpenAppDetailsSettings();
    }
  };

  const stepsReady = [popupGranted === true, hasNotificationAccess, isBatteryExempt, canDrawOverlays];
  const readyCount = stepsReady.filter(Boolean).length;
  const StepNum = ({ n }: { n: number }) => (
    <View style={[styles.stepNum, { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}>
      <Text style={[type.labelLg, { color: colors.onPrimaryContainer }]}>{n}</Text>
    </View>
  );

  return (
    <View style={styles.root} testID="capture-onboarding-screen">
      <ScreenHeader
        title={tr('uiPaymentCapturePrivacy')}
        subtitle={tr('uiGuided4StepSetupInstantOn')}
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={styles.container}>
        <View testID="onboarding-progress">
          <View style={styles.progressHead}>
            <Text style={[type.labelLg, { color: colors.primary }]}>{tr('uiSetupProgress')}</Text>
            <Text style={[type.monoSm, { color: colors.textMuted }]}>{tr('ui0Of4StepsReady1', readyCount)}</Text>
          </View>
          <View style={styles.progressBars}>
            {stepsReady.map((ok, i) => (
              <View key={i} style={[styles.progressBar, { backgroundColor: ok ? colors.owed : colors.surfaceHigh }]} />
            ))}
          </View>
        </View>
        <Card>
          <View style={styles.iconRow}>
            <ShieldCheck color={colors.primary} size={24} />
            <Text style={[styles.heading, { color: colors.text }]}>{tr('uiWhatDivitapReadsDiscards')}</Text>
          </View>
          <Text style={[styles.bullet, { color: colors.text }]}>{tr('ui1OnlyYourAllowlistedWalletAnd')}</Text>
          <Text style={[styles.bullet, { color: colors.text }]}>{tr('ui2RawNotificationTextIsParsed')}</Text>
          <Text style={[styles.bullet, { color: colors.text }]}>{tr('ui3UnconfirmedCapturesStayInYour')}</Text>
        </Card>

        <Toggle
          label={tr('uiIUnderstandAndConsentToLocal')}
          description={tr('uiRecordedLocallyInYourConsentLog')}
          value={acknowledged}
          testID="capture-consent-toggle"
          onValueChange={(next) => void handleToggle(next)}
        />

        <View style={styles.permHead}>
          <Text style={[type.headlineLg, { color: colors.text }]}>{tr('uiPermissions4Steps')}</Text>
          <Text style={[type.labelLg, { color: colors.textMuted }]}>{tr('ui3Required1Optional')}</Text>
        </View>

        <Card testID="onboarding-step1-popup-card">
          <View style={styles.stepHeader}>
            <StepNum n={1} />
            <Text style={[styles.stepTitle, { color: colors.text }]}>
              {t(locale, 'notifPermTitle')}
            </Text>
            {popupGranted !== null ? (
              <Chip label={popupGranted ? tr('uiGranted') : tr('uiCheckAppInfo')} selected={popupGranted} />
            ) : null}
          </View>
          <Text style={[styles.bullet, { color: colors.textMuted }]}>{tr('uiRequiredOnAndroid13SoDivitap')}</Text>
          <Button
            label={t(locale, 'grantPopupBtn')}
            variant="secondary"
            testID="onboarding-grant-popup-btn"
            onPress={() => void handleRequestPostNotifications()}
          />
        </Card>

        <Card testID="onboarding-step2-access-card">
          <View style={styles.stepHeader}>
            <StepNum n={2} />
            <Text style={[styles.stepTitle, { color: colors.text }]}>
              {t(locale, 'notifAccessTitle')}
            </Text>
            <Chip
              label={hasNotificationAccess ? tr('uiEnabled') : tr('uiRequired')}
              selected={hasNotificationAccess}
            />
          </View>
          <Text style={[styles.bullet, { color: colors.textMuted }]}>
            {t(locale, 'restrictedGuideNote')}
          </Text>
          <View style={styles.btnStack}>
            <Button
              label={t(locale, 'openAppInfoBtn')}
              variant="secondary"
              testID="onboarding-app-info-btn"
              onPress={onOpenAppDetailsSettings}
            />
            <Button
              label={
                hasNotificationAccess
                  ? tr('uiNotificationAccessEnabledOpenSettings')
                  : tr('uiOpenAndroidNotificationAccessSettings')
              }
              disabled={!acknowledged}
              testID="onboarding-open-settings-btn"
              onPress={onOpenSystemSettings}
            />
          </View>
        </Card>

        <Card testID="onboarding-step3-battery-card">
          <View style={styles.stepHeader}>
            <StepNum n={3} />
            <Text style={[styles.stepTitle, { color: colors.text }]}>
              {t(locale, 'batteryExemptTitle')}
            </Text>
            <Chip
              label={isBatteryExempt ? tr('uiUnrestricted') : tr('uiOptimized')}
              selected={isBatteryExempt}
            />
          </View>
          <Text style={[styles.bullet, { color: colors.textMuted }]}>{tr('uiSamsungOneUiSleepingAppLimits')}</Text>
          <Button
            label={t(locale, 'allowBatteryBtn')}
            variant="secondary"
            testID="onboarding-battery-btn"
            onPress={onRequestBatteryExemption}
          />
        </Card>

        <Card testID="onboarding-step4-overlay-card">
          <View style={styles.stepHeader}>
            <StepNum n={4} />
            <Text style={[styles.stepTitle, { color: colors.text }]}>
              {t(locale, 'overlayStepTitle')}
            </Text>
            <Chip
              label={canDrawOverlays ? tr('uiEnabled') : tr('uiOptional')}
              selected={canDrawOverlays}
            />
          </View>
          <Text style={[styles.bullet, { color: colors.textMuted }]}>
            {t(locale, 'overlayStepDesc')}
          </Text>
          <Button
            label={t(locale, 'overlayStepBtn')}
            variant="secondary"
            testID="onboarding-overlay-btn"
            onPress={onOpenOverlaySettings}
          />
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
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    marginBottom: tokens.spacing.md,
  },
  heading: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    flex: 1,
  },
  stepHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    marginBottom: tokens.spacing.xs,
  },
  stepTitle: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
    flex: 1,
  },
  bullet: {
    fontSize: tokens.typography.sizes.body,
    marginBottom: tokens.spacing.sm,
  },
  stepNum: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: tokens.spacing.sm },
  progressBars: { flexDirection: 'row', gap: tokens.spacing.sm },
  progressBar: { flex: 1, height: 6, borderRadius: 3 },
  permHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  btnStack: {
    gap: tokens.spacing.sm,
  },
});
