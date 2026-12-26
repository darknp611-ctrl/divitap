import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { FiraCode_600SemiBold } from '@expo-google-fonts/fira-code';
import { MaterialIcons } from '@expo/vector-icons';
import { Platform, SafeAreaView, StatusBar as RNStatusBar, StyleSheet, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BehindSheets, BlurTargetContext, BottomSheetHost, ThemeProvider, tokens, UiTextContext, useTheme, type ThemeMode, type UiText } from '@divitap/ui';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { AppBackdrop } from './src/components/AppBackdrop';
import { BottomNav } from './src/components/BottomNav';
import { AppLock } from './src/components/AppLock';
import { UndoBar } from './src/components/UndoBar';
import { CaptureFlight } from './src/components/CaptureFlight';
import { isAppLockOn, getAppSetting, setAppSetting } from './src/data/localDb';
import { installGlobalErrorHandler } from './src/observability';
import { installSentry } from './src/sentry';
import { LocaleContext, t } from './src/i18n';
import { AppRoutes } from './src/app/AppRoutes';
import { useAppActions } from './src/app/useAppActions';
import { useAppData } from './src/app/useAppData';
import { useAppLinks } from './src/app/useAppLinks';
import { useNavigationStack } from './src/app/useNavigationStack';

installGlobalErrorHandler();
installSentry();

function DiviTapAppShell() {
  const { colors, scheme } = useTheme();
  const nav = useNavigationStack();
  const appData = useAppData(nav);
  const actions = useAppActions(nav, appData);
  useAppLinks(nav, appData);
  const { currentRoute, selectTab } = nav;
  const { data, bootReady } = appData;
  const { flight, undoOffer, closeUndo } = actions;
  const locale = data.locale;
  const uiText = useMemo<UiText>(
    () => ({
      owedToYou: t(locale, 'uiOwedToYou'),
      youOwe: t(locale, 'uiYouOwe'),
      owesYou: t(locale, 'uiOwesYou'),
      settled: t(locale, 'uiSettled'),
      closeSheet: t(locale, 'uiCloseSheet'),
      close: t(locale, 'uiClose'),
      loading: t(locale, 'uiLoading'),
      add: t(locale, 'uiAdd'),
    }),
    [locale]
  );
  const blurTarget = useRef<React.ComponentRef<typeof View>>(null);

  const showNav = bootReady && currentRoute.name === 'tabs';
  // Around everything, because sheets are drawn by BottomSheetHost and not inside their screen.
  return (
    <LocaleContext.Provider value={locale}>
    <UiTextContext.Provider value={uiText}>
    <View style={[styles.body, { backgroundColor: colors.background }]}>
      <BehindSheets style={styles.body}>
      <BlurTargetView ref={blurTarget} style={styles.body}>
        <AppBackdrop />
        <SafeAreaView style={[styles.safe, showNav && styles.underNav]}>
          <View style={styles.body}><AppRoutes {...nav} {...appData} {...actions} /></View>
        </SafeAreaView>
      </BlurTargetView>
      {showNav ? (
        <BlurTargetContext.Provider value={blurTarget}>
          <BottomNav activeTab={currentRoute.tab} locale={data.locale} onSelectTab={selectTab} />
        </BlurTargetContext.Provider>
      ) : null}
      {flight ? <CaptureFlight key={flight.capture.id} flight={flight} rules={data.merchantRules} /> : null}
      </BehindSheets>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <BottomSheetHost />
      {undoOffer ? <UndoBar key={undoOffer.id} offer={undoOffer} locale={data.locale} onClose={closeUndo} /> : null}
    </View>
    </UiTextContext.Provider>
    </LocaleContext.Provider>
  );
}

export default function App() {
  // undefined = still reading the saved theme; null = nothing saved yet (dark is the default).
  const [savedMode, setSavedMode] = useState<ThemeMode | null | undefined>(undefined);
  useEffect(() => {
    getAppSetting<ThemeMode>('theme_mode')
      .then((m) => setSavedMode(m === 'light' || m === 'dark' || m === 'system' ? m : null))
      .catch(() => setSavedMode(null));
  }, []);
  // Read before anything is drawn, so a locked app never shows its content first.
  const [lockOn, setLockOn] = useState<boolean | null>(null);
  useEffect(() => {
    isAppLockOn().then(setLockOn, () => setLockOn(false));
  }, []);
  const [fontsReady, fontError] = useFonts({
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    FiraCode_600SemiBold,
    ...MaterialIcons.font,
  });
  // A font failure must not block the app: text falls back to the system font.
  if ((!fontsReady && !fontError) || savedMode === undefined || lockOn === null) return null;
  return (
    <GestureHandlerRootView style={styles.body}>
    <ThemeProvider initialMode={savedMode ?? 'dark'} onModeChange={(m) => void setAppSetting('theme_mode', m)}>
      <AppLock initiallyOn={lockOn}>
        <ErrorBoundary>
          <DiviTapAppShell />
        </ErrorBoundary>
      </AppLock>
    </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? tokens.spacing.xl) : 0,
    paddingBottom: Platform.OS === 'android' ? tokens.spacing.lg : 0,
  },
  underNav: { paddingBottom: 0 },
  body: {
    flex: 1,
  },
});
