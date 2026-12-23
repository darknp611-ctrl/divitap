import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, Eye, EyeOff, ShieldCheck } from 'lucide-react-native';
import {
  Banner,
  BottomSheet,
  Button,
  Card,
  Chip,
  GoogleButton,
  Input,
  SkeletonLoader,
  Snackbar,
  Toggle,
  TopBar,
  tokens,
  useTheme,
} from '@divitap/ui';
import { authErrorKey, checkPassword } from '@divitap/core';
import {
  getSupabaseConfig,
  resendSignupEmail,
  resetPasswordForEmail,
  signInWithEmail,
  signInWithGoogle,
  signOut,
  signUpWithEmail,
} from '../data/repository';
import { t, type AppLocale } from '../i18n';
import { reportError } from '../observability';
import { AccountEditor } from '../components/settings/AccountEditor';

export type AuthMode = 'signin' | 'create' | 'forgot' | 'check-email';

export interface AuthScreenProps {
  locale: AppLocale;
  authEmail: string | null;
  initialMode?: AuthMode;
  /** Opened from a reset or confirmation link that expired or belongs to another phone (Design 4). */
  linkExpired?: boolean;
  /** Shown after an email-change link was opened. */
  notice?: 'emailHalfway' | 'emailChanged';
  hasPassword: boolean;
  pendingEmail: string | null;
  hasNotificationAccess: boolean;
  isDebugBuild: boolean;
  onAuthChanged: () => Promise<void>;
  onOpenCaptureOnboarding: () => void;
  onOpenPlayground?: () => void;
  onBack: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen({
  locale,
  authEmail,
  initialMode = 'signin',
  linkExpired = false,
  notice,
  hasPassword,
  pendingEmail,
  hasNotificationAccess,
  isDebugBuild,
  onAuthChanged,
  onOpenCaptureOnboarding,
  onOpenPlayground,
  onBack,
}: AuthScreenProps) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [policyModalOpen, setPolicyModalOpen] = useState<'privacy' | 'terms' | null>(null);

  const [nameError, setNameError] = useState<string | undefined>();
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [consentError, setConsentError] = useState<string | undefined>();

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCapturePrompt, setShowCapturePrompt] = useState(false);

  const [simulateOffline, setSimulateOffline] = useState(false);
  const [samplePreviewActive, setSamplePreviewActive] = useState(false);

  const hasBackend = getSupabaseConfig() !== null && !simulateOffline;
  const showDebug = __DEV__ || isDebugBuild;

  const { meetsLength, meetsComplexity } = checkPassword(password);
  const showError = (e: unknown) => setBannerError(t(locale, authErrorKey(e)));

  const clearErrors = () => {
    setNameError(undefined);
    setEmailError(undefined);
    setPasswordError(undefined);
    setConsentError(undefined);
    setBannerError(null);
  };

  const switchMode = (next: AuthMode) => {
    clearErrors();
    setStatusMessage(null);
    setMode(next);
  };

  const handleToggleSample = () => {
    clearErrors();
    if (samplePreviewActive) {
      setFullName('');
      setEmail('');
      setPassword('');
      setAcceptedTerms(false);
      setSamplePreviewActive(false);
      return;
    }
    if (!__DEV__) return; // stripped from release bundles together with the sample values
    setFullName('Maya Patel');
    setEmail('maya.patel@example.com');
    setPassword('DiviTap2026!');
    setAcceptedTerms(true);
    setSamplePreviewActive(true);
  };

  const handleCreateAccount = async () => {
    clearErrors();
    setStatusMessage(null);
    let valid = true;
    if (!fullName.trim()) {
      setNameError(t(locale, 'authValidationName'));
      valid = false;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailError(t(locale, 'authValidationEmail'));
      valid = false;
    }
    if (!meetsLength || !meetsComplexity) {
      setPasswordError(t(locale, 'authValidationPassword'));
      valid = false;
    }
    if (!acceptedTerms) {
      setConsentError(t(locale, 'authValidationConsent'));
      valid = false;
    }
    if (!valid || !hasBackend) return;

    setBusy(true);
    try {
      const session = await signUpWithEmail(email.trim(), password, fullName.trim());
      if (!session) {
        // Email confirmation is on: the account exists but is not signed in until the link is opened.
        setMode('check-email');
        return;
      }
      await onAuthChanged();
      if (!hasNotificationAccess) {
        setShowCapturePrompt(true);
      } else {
        onBack();
      }
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = async () => {
    clearErrors();
    setStatusMessage(null);
    let valid = true;
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailError(t(locale, 'authValidationEmail'));
      valid = false;
    }
    if (!password) {
      setPasswordError(t(locale, 'authValidationPassword'));
      valid = false;
    }
    if (!valid || !hasBackend) return;

    setBusy(true);
    try {
      await signInWithEmail(email.trim(), password);
      await onAuthChanged();
      if (!hasNotificationAccess) {
        setShowCapturePrompt(true);
      } else {
        onBack();
      }
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    clearErrors();
    setStatusMessage(null);
    if (!hasBackend) return;
    setBusy(true);
    try {
      if (!(await signInWithGoogle())) return; // the person closed the browser
      await onAuthChanged();
      if (!hasNotificationAccess) setShowCapturePrompt(true);
      else onBack();
    } catch (e) {
      reportError(e, 'google-sign-in');
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async () => {
    clearErrors();
    setStatusMessage(null);
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailError(t(locale, 'authValidationEmail'));
      return;
    }
    if (!hasBackend) return;

    setBusy(true);
    try {
      await resetPasswordForEmail(email.trim());
      setStatusMessage(`${t(locale, 'authResetSentMsg')} ${t(locale, 'authOpenOnThisPhone')}`);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const headerTitle =
    mode === 'create'
      ? t(locale, 'welcomeCreateAccountBtn')
      : mode === 'check-email'
      ? t(locale, 'authCheckEmailTitle')
      : mode === 'forgot'
      ? t(locale, 'authForgotPasswordTitle')
      : t(locale, 'welcomeSignInBtn');

  const createDisabledReason = !hasBackend
    ? t(locale, 'authDisabledBackendReason')
    : !fullName.trim() || !EMAIL_PATTERN.test(email.trim()) || !meetsLength || !meetsComplexity
    ? t(locale, 'authDisabledFieldsReason')
    : !acceptedTerms
    ? t(locale, 'authDisabledConsentReason')
    : undefined;

  const signInDisabledReason = !hasBackend
    ? t(locale, 'authDisabledBackendReason')
    : !EMAIL_PATTERN.test(email.trim()) || !password
    ? t(locale, 'authDisabledFieldsReason')
    : undefined;

  const forgotDisabledReason = !hasBackend
    ? t(locale, 'authDisabledBackendReason')
    : !EMAIL_PATTERN.test(email.trim())
    ? t(locale, 'authDisabledFieldsReason')
    : undefined;

  return (
    <View style={styles.root} testID="auth-screen">
      <TopBar
        title={headerTitle}
        subtitle={hasBackend ? undefined : t(locale, 'welcomeOfflinePill')}
        onBack={onBack}
        backTestID="screen-back-btn"
      />

      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {mode !== 'forgot' && mode !== 'check-email' ? (
          <View style={styles.modeRow}>
            <Chip
              label={t(locale, 'welcomeSignInBtn')}
              tone="secondary"
              selected={mode === 'signin'}
              testID="auth-tab-signin"
              onPress={() => switchMode('signin')}
            />
            <Chip
              label={t(locale, 'welcomeCreateAccountBtn')}
              tone="secondary"
              selected={mode === 'create'}
              testID="auth-tab-create"
              onPress={() => switchMode('create')}
            />
          </View>
        ) : null}

        {!hasBackend ? (
          <Banner
            tone="warning"
            title={t(locale, 'authBackendMissingTitle')}
            message={t(locale, 'authBackendMissingBody')}
            testID="auth-backend-banner"
          />
        ) : null}

        {linkExpired && !authEmail && mode !== 'forgot' ? (
          <Banner
            tone="warning"
            title={t(locale, 'authLinkExpired')}
            testID="auth-link-expired-banner"
            action={
              <Button
                label={t(locale, 'authSendResetBtn')}
                variant="text"
                testID="auth-link-expired-reset-btn"
                onPress={() => switchMode('forgot')}
              />
            }
          />
        ) : null}

        {notice ? (
          <Banner
            tone={notice === 'emailChanged' ? 'success' : 'info'}
            title={t(locale, notice === 'emailChanged' ? 'accountEmailChanged' : 'accountEmailHalfway')}
            testID="auth-email-notice"
          />
        ) : null}

        {bannerError ? (
          <Banner
            tone="error"
            title={bannerError}
            testID="auth-error-banner"
          />
        ) : null}

        {showCapturePrompt && !hasNotificationAccess ? (
          <Card style={styles.capturePromptCard} testID="auth-capture-prompt">
            <View style={styles.promptHeader}>
              <View style={[styles.promptIcon, { backgroundColor: colors.primarySoft }]}>
                <ShieldCheck color={colors.primary} size={22} />
              </View>
              <Text style={[styles.promptTitle, { color: colors.text }]}>
                {t(locale, 'authCapturePromptTitle')}
              </Text>
            </View>
            <Text style={[styles.promptBody, { color: colors.textMuted }]}>
              {t(locale, 'authCapturePromptBody')}
            </Text>
            <Button
              label={t(locale, 'authCapturePromptCta')}
              variant="primary"
              testID="auth-capture-prompt-cta"
              onPress={onOpenCaptureOnboarding}
            />
            <Button
              label={t(locale, 'authCapturePromptSkip')}
              variant="text"
              testID="auth-capture-prompt-skip"
              onPress={onBack}
            />
          </Card>
        ) : null}

        {authEmail ? (
          <Card style={styles.card}>
            <Text style={[styles.statusLabel, { color: colors.text }]}>
              {t(locale, 'authSignedInAsLabel')} {authEmail}
            </Text>
            <AccountEditor locale={locale} email={authEmail} hasPassword={hasPassword} pendingEmail={pendingEmail} onChanged={onAuthChanged} />
            <Button
              label={t(locale, 'authSignOutBtn')}
              variant="destructive"
              testID="auth-signout-btn"
              onPress={() => {
                void signOut()
                  .catch((err: unknown) => reportError(err, 'sign-out'))
                  .then(onAuthChanged);
              }}
            />
          </Card>
        ) : mode === 'check-email' ? (
          <Card style={styles.card} testID="auth-check-email-card">
            <Text style={[styles.helperText, { color: colors.text }]}>
              {t(locale, 'authCheckEmailBody').replace('{email}', email.trim())}
            </Text>
            <Text style={[styles.helperText, { color: colors.textMuted }]}>{t(locale, 'authOpenOnThisPhone')}</Text>
            <Button
              label={t(locale, 'authResendEmailBtn')}
              variant="secondary"
              disabled={busy}
              testID="auth-resend-email-btn"
              onPress={() => {
                setBusy(true);
                resendSignupEmail(email.trim())
                  .then(() => setStatusMessage(t(locale, 'authResendDone')))
                  .catch(showError)
                  .finally(() => setBusy(false));
              }}
            />
            <Button
              label={t(locale, 'authBackToSignInBtn')}
              variant="text"
              testID="auth-check-email-back-btn"
              onPress={() => switchMode('signin')}
            />
          </Card>
        ) : mode === 'forgot' ? (
          <Card style={styles.card} testID="auth-forgot-card">
            <Text style={[styles.helperText, { color: colors.textMuted }]}>
              {t(locale, 'authForgotPasswordSubtitle')}
            </Text>
            <Input
              label={t(locale, 'authEmailLabel')}
              value={email}
              onChangeText={(txt) => {
                setEmail(txt);
                setEmailError(undefined);
              }}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              error={emailError}
              testID="auth-forgot-email-input"
            />
            {busy ? <SkeletonLoader lines={2} testID="auth-loading-skeleton" /> : null}
            <Button
              label={t(locale, 'authSendResetBtn')}
              variant="primary"
              disabled={busy || Boolean(forgotDisabledReason)}
              disabledReason={forgotDisabledReason}
              testID="auth-send-reset-btn"
              onPress={() => void handleForgotSubmit()}
            />
            <Button
              label={t(locale, 'authBackToSignInBtn')}
              variant="text"
              testID="auth-back-signin-btn"
              onPress={() => switchMode('signin')}
            />
          </Card>
        ) : (
          <Card style={styles.card} testID="auth-form-card">
            {mode === 'create' ? (
              <Input
                label={t(locale, 'authNameLabel')}
                value={fullName}
                onChangeText={(txt) => {
                  setFullName(txt);
                  setNameError(undefined);
                }}
                placeholder={t(locale, 'authNamePlaceholder')}
                autoCapitalize="words"
                error={nameError}
                testID="auth-name-input"
              />
            ) : null}

            <Input
              label={t(locale, 'authEmailLabel')}
              value={email}
              onChangeText={(txt) => {
                setEmail(txt);
                setEmailError(undefined);
              }}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              error={emailError}
              testID="auth-email-input"
            />

            <Input
              label={t(locale, 'authPasswordLabel')}
              value={password}
              onChangeText={(txt) => {
                setPassword(txt);
                setPasswordError(undefined);
              }}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              error={passwordError}
              testID="auth-password-input"
              rightElement={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? t(locale, 'authHidePassword') : t(locale, 'authShowPassword')
                  }
                  onPress={() => setShowPassword((prev) => !prev)}
                  testID="auth-toggle-password-btn"
                  style={styles.eyeBtn}
                >
                  {showPassword ? (
                    <EyeOff color={colors.textMuted} size={20} />
                  ) : (
                    <Eye color={colors.textMuted} size={20} />
                  )}
                </Pressable>
              }
            />

            {mode === 'create' ? (
              <View style={styles.rulesWrap} testID="auth-password-rules">
                <Text
                  style={[
                    styles.ruleText,
                    { color: meetsLength ? colors.positive : colors.textMuted },
                  ]}
                >
                  {meetsLength ? '✓ ' : '• '}
                  {t(locale, 'authPasswordRuleLength')}
                </Text>
                <Text
                  style={[
                    styles.ruleText,
                    { color: meetsComplexity ? colors.positive : colors.textMuted },
                  ]}
                >
                  {meetsComplexity ? '✓ ' : '• '}
                  {t(locale, 'authPasswordRuleComplexity')}
                </Text>

                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: acceptedTerms }}
                  accessibilityLabel={t(locale, 'authConsentLabel')}
                  onPress={() => {
                    setAcceptedTerms((prev) => !prev);
                    setConsentError(undefined);
                  }}
                  testID="auth-consent-checkbox"
                  style={styles.consentRow}
                >
                  <View
                    style={[
                      styles.checkbox,
                      {
                        backgroundColor: acceptedTerms ? colors.primaryFill : colors.surface,
                        borderColor: consentError
                          ? colors.negative
                          : acceptedTerms
                          ? colors.primary
                          : colors.border,
                      },
                    ]}
                  >
                    {acceptedTerms ? <Check color={colors.onPrimary} size={16} /> : null}
                  </View>
                  <Text style={[styles.consentCopy, { color: colors.text }]}>
                    {t(locale, 'authConsentLabel')}
                  </Text>
                </Pressable>
                {consentError ? (
                  <Text style={[styles.errorText, { color: colors.negative }]}>{consentError}</Text>
                ) : null}
                <View style={styles.legalLinksRow}>
                  <Button
                    label={t(locale, 'authPrivacyLink')}
                    variant="text"
                    testID="auth-privacy-link-btn"
                    onPress={() => setPolicyModalOpen('privacy')}
                  />
                  <Button
                    label={t(locale, 'authTermsLink')}
                    variant="text"
                    testID="auth-terms-link-btn"
                    onPress={() => setPolicyModalOpen('terms')}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.forgotRow}>
                <Button
                  label={t(locale, 'authForgotPasswordLink')}
                  variant="text"
                  testID="auth-forgot-link"
                  onPress={() => switchMode('forgot')}
                />
              </View>
            )}

            {busy ? <SkeletonLoader lines={2} testID="auth-loading-skeleton" /> : null}

            {mode === 'create' ? (
              <Button
                label={t(locale, 'welcomeCreateAccountBtn')}
                variant="primary"
                disabled={busy || Boolean(createDisabledReason)}
                disabledReason={createDisabledReason}
                testID="auth-signup-btn"
                onPress={() => void handleCreateAccount()}
              />
            ) : (
              <Button
                label={t(locale, 'welcomeSignInBtn')}
                variant="primary"
                disabled={busy || Boolean(signInDisabledReason)}
                disabledReason={signInDisabledReason}
                testID="auth-signin-btn"
                onPress={() => void handleSignIn()}
              />
            )}

            <GoogleButton label={t(locale, 'authGoogleBtn')} disabled={busy || !hasBackend} onPress={() => void handleGoogle()} />
            <Text style={[styles.errorText, { color: colors.textMuted }]}>{t(locale, 'authGoogleConsent')}</Text>

            <Button
              label={
                mode === 'create'
                  ? t(locale, 'authSwitchToSignIn')
                  : t(locale, 'authSwitchToCreate')
              }
              variant="text"
              testID="auth-switch-mode-btn"
              onPress={() => switchMode(mode === 'create' ? 'signin' : 'create')}
            />
          </Card>
        )}

        <Snackbar
          visible={Boolean(statusMessage)}
          tone="success"
          message={statusMessage ?? ''}
          testID="auth-status-snackbar"
        />

        {showDebug ? (
          <Card style={styles.card} testID="auth-debug-card">
            <Text style={[styles.debugHeading, { color: colors.textMuted }]}>
              {t(locale, 'authDebugSectionTitle')}
            </Text>
            <Toggle
              label={t(locale, 'authOfflinePreviewToggle')}
              value={simulateOffline}
              testID="auth-debug-offline-toggle"
              onValueChange={setSimulateOffline}
            />
            <View style={styles.debugRow}>
              <Button
                label={
                  samplePreviewActive
                    ? t(locale, 'authClearSampleBtn')
                    : t(locale, 'authSampleDataBtn')
                }
                variant="secondary"
                testID="auth-debug-sample-btn"
                onPress={handleToggleSample}
              />
              {!hasNotificationAccess ? (
                <Button
                  label={t(locale, 'authCapturePromptCta')}
                  variant="ghost"
                  testID="auth-debug-capture-prompt-btn"
                  onPress={() => setShowCapturePrompt((prev) => !prev)}
                />
              ) : null}
              {onOpenPlayground ? (
                <Button
                  label="Playground"
                  variant="ghost"
                  testID="auth-debug-playground-btn"
                  onPress={onOpenPlayground}
                />
              ) : null}
            </View>
          </Card>
        ) : null}
      </ScrollView>

      <BottomSheet
        visible={policyModalOpen !== null}
        title={t(locale, policyModalOpen === 'terms' ? 'authTermsLink' : 'authPrivacyLink')}
        onClose={() => setPolicyModalOpen(null)}
        testID="auth-policy-sheet"
      >
        <Text style={[styles.sheetBody, { color: colors.text }]}>
          {policyModalOpen === 'terms'
            ? t(locale, 'authTermsSummary')
            : `${t(locale, 'privacyPolicySummary')}\n\n${t(locale, 'privacyPolicyAccount')}`}
        </Text>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    padding: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  modeRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  card: {
    gap: tokens.spacing.sm,
  },
  helperText: {
    fontSize: tokens.typography.sizes.body,
  },
  statusLabel: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
  eyeBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesWrap: {
    gap: tokens.spacing.xs,
    marginBottom: tokens.spacing.sm,
  },
  ruleText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
  },
  consentRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.sm,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: tokens.radius.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentCopy: {
    flex: 1,
    fontSize: tokens.typography.sizes.caption,
  },
  errorText: {
    fontSize: tokens.typography.sizes.caption,
  },
  legalLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  forgotRow: {
    alignItems: 'flex-end',
  },
  capturePromptCard: {
    gap: tokens.spacing.sm,
  },
  promptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  promptIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptTitle: {
    flex: 1,
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  promptBody: {
    fontSize: tokens.typography.sizes.body,
  },
  debugHeading: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  debugRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  sheetBody: {
    fontSize: tokens.typography.sizes.body,
    lineHeight: 22,
  },
});
