import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { authErrorKey, checkPassword } from '@divitap/core';
import { Banner, Button, Card, Input, TopBar, tokens, useTheme } from '@divitap/ui';
import { updatePassword } from '../data/supabaseClient';
import { t, type AppLocale } from '../i18n';

/** Opened from a password-reset link once its code is exchanged; the user is signed in here (Design 4). */
export function SetPasswordScreen({ locale, onDone }: { locale: AppLocale; onDone: () => void }) {
  const { colors } = useTheme();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const rule = checkPassword(password);

  const save = async () => {
    if (!rule.ok) {
      setError(t(locale, 'authValidationPassword'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updatePassword(password);
      setSaved(true);
    } catch (e) {
      setError(t(locale, authErrorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]} testID="set-password-screen">
      <TopBar title={t(locale, 'setPasswordTitle')} onBack={onDone} backTestID="screen-back-btn" />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {saved ? <Banner tone="success" title={t(locale, 'setPasswordDone')} testID="set-password-done" /> : null}
        {error ? <Banner tone="error" title={error} testID="set-password-error" /> : null}
        <Card>
          <Input
            label={t(locale, 'setPasswordLabel')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            helperText={t(locale, 'authValidationPassword')}
            testID="set-password-input"
          />
          {saved ? null : (
            <Button
              label={t(locale, 'setPasswordSave')}
              disabled={busy || !rule.ok}
              testID="set-password-save-btn"
              onPress={() => void save()}
            />
          )}
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: tokens.spacing.lg, gap: tokens.spacing.md },
});
