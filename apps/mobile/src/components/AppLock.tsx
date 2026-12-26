import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Keyboard, StyleSheet, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Button, Logo, tokens, type, useTheme } from '@divitap/ui';
import { getLocalLocale, setAppLock } from '../data/repository';
import { t, type AppLocale } from '../i18n';
import { reportError } from '../observability';
import { locksAgain } from '../utils/appLock';

interface AppLockState {
  readonly on: boolean;
  /** Asks for the fingerprint, face or phone PIN first. 'no-screen-lock': the phone itself has none. */
  readonly change: (on: boolean) => Promise<'done' | 'refused' | 'no-screen-lock'>;
}
const Context = createContext<AppLockState>({ on: false, change: async () => 'refused' });
export const useAppLock = () => useContext(Context);

const phoneHasLock = async () => (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;

/** Optional lock over the whole app: at start, and when the app comes back after a minute away. */
export function AppLock({ initiallyOn, children }: { initiallyOn: boolean; children: React.ReactNode }) {
  const { colors } = useTheme();
  const [on, setOn] = useState(initiallyOn);
  const [locked, setLocked] = useState(initiallyOn);
  const [locale, setLocale] = useState<AppLocale>('en');
  const leftAt = useRef<number | null>(null);
  const asking = useRef(false);

  const ask = useCallback(async (): Promise<boolean> => {
    const lang = await getLocalLocale();
    setLocale(lang);
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: t(lang, 'lockPrompt') });
    return result.success;
  }, []);

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      // The phone's own lock was removed since: nothing is left to ask for, and the data must stay reachable.
      if (!(await phoneHasLock()) || (await ask())) setLocked(false);
    } catch (err) {
      reportError(err, 'app-lock');
    } finally {
      asking.current = false;
    }
  }, [ask]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt.current = Date.now();
      else if (state === 'active' && on && locksAgain(leftAt.current, Date.now())) setLocked(true);
    });
    return () => sub.remove();
  }, [on]);

  useEffect(() => {
    if (!locked) return;
    Keyboard.dismiss();
    void unlock();
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => back.remove();
  }, [locked, unlock]);

  const change = useCallback<AppLockState['change']>(
    async (next) => {
      if (!(await phoneHasLock())) return 'no-screen-lock';
      if (!(await ask())) return 'refused';
      await setAppLock(next);
      setOn(next);
      return 'done';
    },
    [ask]
  );
  const value = useMemo(() => ({ on, change }), [on, change]);

  return (
    <Context.Provider value={value}>
      <View style={styles.app} importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={locked}>
        {children}
      </View>
      {locked ? (
        <View style={[styles.cover, { backgroundColor: colors.background }]} accessibilityViewIsModal testID="app-lock-screen">
          <Logo size={72} />
          <Text accessibilityRole="header" style={[type.headlineSm, { color: colors.text }]}>{t(locale, 'lockTitle')}</Text>
          <Button label={t(locale, 'lockOpen')} onPress={() => void unlock()} testID="app-lock-open-btn" />
        </View>
      ) : null}
    </Context.Provider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.lg,
    padding: tokens.spacing.lg,
    // Over open sheets and the Undo bar.
    zIndex: 2000,
    elevation: 2000,
  },
});
