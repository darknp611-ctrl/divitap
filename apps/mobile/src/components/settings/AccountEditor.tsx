import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { authErrorKey, checkPassword } from '@divitap/core';
import { Banner, Button, Input, tokens, useTheme } from '@divitap/ui';
import { changeEmail, changePassword, refreshAccount } from '../../data/repository';
import { t, type AppLocale, type TranslationKey } from '../../i18n';
import { reportError } from '../../observability';

export interface AccountEditorProps {
  locale: AppLocale;
  email: string;
  hasPassword: boolean;
  pendingEmail: string | null;
  onChanged: () => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Change the sign-in email or password. Both ask for the current password first. */
export function AccountEditor({ locale, email, hasPassword, pendingEmail, onChanged }: AccountEditorProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState<'email' | 'password' | null>(null);
  const [value, setValue] = useState('');
  const [current, setCurrent] = useState('');
  const [error, setError] = useState<TranslationKey | null>(null);
  const [done, setDone] = useState<TranslationKey | null>(null);
  const [busy, setBusy] = useState(false);
  // The new address may have been confirmed on another device since this phone last looked.
  const changed = useRef(onChanged);
  changed.current = onChanged;
  useEffect(() => {
    if (!pendingEmail) return;
    refreshAccount()
      .then(() => changed.current())
      .catch((err: unknown) => reportError(err, 'refresh-account'));
  }, [pendingEmail]);
  const say = (key: TranslationKey) => t(locale, key).replace('{email}', pendingEmail ?? '');

  if (!hasPassword) {
    return (
      <Text style={[styles.note, { color: colors.textMuted }]} testID="account-managed-note">
        {t(locale, 'accountManagedElsewhere')}
      </Text>
    );
  }

  const show = (next: 'email' | 'password' | null) => {
    setOpen(next);
    setValue('');
    setCurrent('');
    setError(null);
    setDone(null);
  };

  const submit = async () => {
    const next = open === 'email' ? value.trim() : value;
    const rules = checkPassword(next);
    if (open === 'email' && !EMAIL_PATTERN.test(next)) return setError('authValidationEmail');
    if (open === 'email' && next.toLowerCase() === email.toLowerCase()) return setError('accountSameEmail');
    if (open === 'password' && !(rules.meetsLength && rules.meetsComplexity)) return setError('authValidationPassword');
    setError(null);
    setBusy(true);
    try {
      let result: TranslationKey | null = 'accountPasswordChanged';
      // While the new address waits for its link, the banner below says so.
      if (open === 'email') result = (await changeEmail(next, current)) ? null : 'accountEmailChanged';
      else await changePassword(next, current);
      await onChanged();
      show(null);
      setDone(result);
    } catch (err) {
      // The email is the account's own, so only the password typed here can be wrong.
      const key = authErrorKey(err);
      setError(key === 'authErrorInvalidCredentials' ? 'accountWrongPassword' : key);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      {pendingEmail ? <Banner tone="info" title={say('accountEmailSent')} testID="account-email-pending" /> : null}
      {done ? <Banner tone="success" title={say(done)} testID="account-changed-banner" /> : null}
      {error && error !== 'accountWrongPassword' ? <Banner tone="error" title={t(locale, error)} testID="account-error-banner" /> : null}
      {open ? (
        <>
          <Input
            label={t(locale, 'accountCurrentPassword')}
            value={current}
            onChangeText={setCurrent}
            secureTextEntry
            autoCapitalize="none"
            error={error === 'accountWrongPassword' ? t(locale, error) : undefined}
            testID="account-current-password-input"
          />
          <Input
            label={t(locale, open === 'email' ? 'accountNewEmail' : 'accountNewPassword')}
            value={value}
            onChangeText={setValue}
            secureTextEntry={open === 'password'}
            keyboardType={open === 'email' ? 'email-address' : 'default'}
            autoCapitalize="none"
            helperText={open === 'password' ? `${t(locale, 'authPasswordRuleLength')} • ${t(locale, 'authPasswordRuleComplexity')}` : undefined}
            testID="account-new-value-input"
          />
          <Button label={t(locale, 'profileSaveBtn')} disabled={busy || !current || !value} onPress={() => void submit()} testID="account-save-btn" />
          <Button label={t(locale, 'authCancel')} variant="text" disabled={busy} onPress={() => show(null)} testID="account-cancel-btn" />
        </>
      ) : (
        <>
          <Button label={t(locale, 'accountChangeEmail')} variant="secondary" onPress={() => show('email')} testID="account-change-email-btn" />
          <Button label={t(locale, 'accountChangePassword')} variant="secondary" onPress={() => show('password')} testID="account-change-password-btn" />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.spacing.sm },
  note: { fontSize: tokens.typography.sizes.body },
});
