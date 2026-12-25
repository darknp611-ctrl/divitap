import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, tokens, type, useTheme } from '@divitap/ui';
import { getLocalLocale } from '../data/repository';
import { t, type AppLocale } from '../i18n';
import { getLastErrorId, reportError } from '../observability';

function Recovery({ onRetry }: { onRetry: () => void }) {
  const { colors } = useTheme();
  const [locale, setLocale] = useState<AppLocale>('en');
  useEffect(() => {
    // The database may be what failed; then this page stays in English.
    getLocalLocale().then(setLocale, () => undefined);
  }, []);
  const id = getLastErrorId();
  return (
    <View style={[styles.page, { backgroundColor: colors.background }]} accessibilityRole="alert" testID="crash-screen">
      <Text style={[type.headlineMd, { color: colors.text }]}>{t(locale, 'crashTitle')}</Text>
      <Text style={[type.bodyMd, { color: colors.textMuted }]}>{t(locale, 'crashBody')}</Text>
      {id ? (
        <Text selectable style={[type.bodySm, { color: colors.textMuted }]}>
          {t(locale, 'crashCode').replace('{id}', id)}
        </Text>
      ) : null}
      <Button label={t(locale, 'crashRetry')} testID="crash-retry-btn" onPress={onRetry} />
    </View>
  );
}

/** Without this, one error while drawing leaves the whole app blank. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    reportError(error, 'render');
    // The id is made here, after the first draw of the recovery page.
    this.forceUpdate();
  }

  render() {
    return this.state.failed ? <Recovery onRetry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'center', gap: tokens.spacing.md, padding: tokens.spacing.lg },
});
