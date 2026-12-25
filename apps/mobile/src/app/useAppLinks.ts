import { useCallback, useEffect, useRef } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { parseAuthUrl, type AuthLink } from '@divitap/core';
import { t } from '../i18n';
import { getAppSetting, setAppSetting } from '../data/localDb';
import { getCurrentSession, exchangeAuthCode, getSupabaseConfig, signOut } from '../data/supabaseClient';
import { isGoogleSignInOpen } from '../data/account';
import { divitapCapture } from '../native/divitapCapture';
import { joinCodeFrom } from '../utils/joinLink';
import type { AppData } from './useAppData';
import type { Navigation } from './useNavigationStack';

function parseCaptureIdFromUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const match = /[?&]captureId=([^&]+)/.exec(url);
  try {
    return match ? decodeURIComponent(match[1]) : undefined;
  } catch {
    return undefined; // a malformed link such as captureId=%
  }
}

/** Links that open the app, new captures, and coming back to the app. */
export function useAppLinks({ setRouteStack, setJoinCode, setSelectedGroupId }: Navigation, { refreshAll, dataRef, syncRunnerRef }: AppData) {
  const handledAuthCodesRef = useRef<Set<string>>(new Set());

  // A reset or confirmation link (Design 4). Codes are remembered so a remount never re-uses one.
  const handleAuthLink = useCallback(async (link: AuthLink) => {
    const expired = () =>
      setRouteStack([{ name: 'tabs', tab: 'settings' }, { name: 'auth', initialMode: 'signin', linkExpired: true }]);
    // The sign-in screen is waiting for this very link and uses its one-time code itself.
    if (isGoogleSignInOpen()) return;
    if (link.kind === 'halfway') {
      setRouteStack([{ name: 'tabs', tab: 'settings' }, { name: 'auth', notice: 'emailHalfway' }]);
      return;
    }
    if (link.kind === 'error' || !getSupabaseConfig()) {
      expired();
      return;
    }
    if (handledAuthCodesRef.current.has(link.code)) return;
    handledAuthCodesRef.current.add(link.code);
    const finish = async () => {
      try {
        await exchangeAuthCode(link.code);
        await refreshAll();
        setRouteStack(
          link.flow === 'reset'
            ? [{ name: 'tabs', tab: 'settings' }, { name: 'setPassword' }]
            : [{ name: 'tabs', tab: 'settings' }]
        );
      } catch {
        expired();
      }
    };
    const session = await getCurrentSession();
    if (!session) {
      await finish();
      return;
    }
    // Confirming a new email for the account in use: signing out first would throw away the key this link needs.
    if (link.flow === 'confirm' && session.user.new_email) {
      await finish();
      if ((await getCurrentSession())?.user.email === session.user.new_email) {
        setRouteStack([{ name: 'tabs', tab: 'settings' }, { name: 'auth', notice: 'emailChanged' }]);
      }
      return;
    }
    // shortcut: asks whenever someone is signed in, since a link does not say whose it is before the exchange.
    const locale = dataRef.current.locale;
    Alert.alert(
      t(locale, 'authSwitchAccountTitle'),
      t(locale, 'authSwitchAccountBody').replace('{email}', session.user.email ?? ''),
      [
        { text: t(locale, 'authCancel'), style: 'cancel' },
        {
          text: t(locale, 'authSwitchAccountConfirm'),
          onPress: () => void signOut().then(finish),
        },
      ]
    );
  }, [refreshAll, dataRef, setRouteStack]);

  useEffect(() => {
    // New captures land quietly in the Item box; no sheet pops up over the app.
    const unsubNative = divitapCapture.subscribeCaptureEvents(() => {
      void refreshAll();
    });
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncRunnerRef.current?.resume();
        void refreshAll();
      } else {
        syncRunnerRef.current?.pause();
      }
    });
    const openCaptureUrl = (url: string | null | undefined) => {
      const authLink = parseAuthUrl(url);
      if (authLink) {
        void handleAuthLink(authLink);
        return;
      }
      const join = joinCodeFrom(url);
      if (join) {
        setJoinCode(join);
        void setAppSetting('handled_join_link', url);
        setSelectedGroupId(null);
        setRouteStack([{ name: 'tabs', tab: 'groups' }]);
        return;
      }
      const focusedCaptureId = parseCaptureIdFromUrl(url);
      if (focusedCaptureId) {
        setRouteStack([{ name: 'tabs', tab: 'home', focusedCaptureId }]);
        void refreshAll();
      }
    };
    void (async () => {
      const url = await Linking.getInitialURL();
      // Android hands over the link an app was opened with again each time it restarts that app. The invite page numbers every tap.
      if (joinCodeFrom(url) && url === (await getAppSetting<string>('handled_join_link'))) return;
      openCaptureUrl(url);
    })();
    const linkSub = Linking.addEventListener('url', ({ url }) => openCaptureUrl(url));
    return () => {
      unsubNative();
      appStateSub.remove();
      linkSub.remove();
    };
  }, [refreshAll, handleAuthLink, syncRunnerRef, setJoinCode, setRouteStack, setSelectedGroupId]);
}
