import * as Network from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import {
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { FiraCode_600SemiBold } from '@expo-google-fonts/fira-code';
import { MaterialIcons } from '@expo/vector-icons';
import {
  Alert,
  AppState,
  BackHandler,
  Linking,
  Platform,
  SafeAreaView,
  StatusBar as RNStatusBar,
  StyleSheet,
  View,
} from 'react-native';
import {
  personalRuleFor,
  backAction,
  detectDeviceDefaultCurrency,
  entryForView,
  LOCAL_PLACEHOLDER_USER_ID,
  parseAuthUrl,
  resolveCurrentIdentity,
  resolveIdFields,
  resolveClaimedMembers,
  resolveLedgerEntry,
  routeCapture,
  settlementNews,
  type AuthLink,
  type CaptureRecord,
  type LedgerEntry,
  type RecurringRule,
} from '@divitap/core';
import { BlurTargetView } from 'expo-blur';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BlurTargetContext, BottomSheetHost, DesignPlayground, SkeletonLoader, ThemeProvider, tokens, useTheme, type ThemeMode } from '@divitap/ui';
import { t, type AppLocale } from './src/i18n';
import { applyLayoutDirection } from './src/i18n/direction';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { AppBackdrop } from './src/components/AppBackdrop';
import { BottomNav } from './src/components/BottomNav';
import { AppLock } from './src/components/AppLock';
import { UndoBar, type UndoOffer } from './src/components/UndoBar';
import { createUuidV4 } from './src/utils/formatting';
import { CaptureFlight, type Flight, type FlightRect } from './src/components/CaptureFlight';
import {
  addLocalGroupMember,
  appendLocalLedgerEntries,
  appendLocalLedgerEntry,
  appendLocalPersonalEntry,
  archiveLocalGroup,
  deleteLocalPersonalSpace,
  listLocalPersonalRecurring,
  runDuePersonalRecurring,
  unarchiveLocalGroup,
  updateLocalPersonalEntry,
  upsertLocalBudget,
  deleteLocalBudget,
  isAppLockOn,
  claimLocalFriend,
  removeLocalFriend,
  createLocalFriend,
  createLocalGroup,
  createLocalPersonalSpace,
  listRoutedCaptureIds,
  listPendingPayments,
  addPendingPayment,
  routePendingPayment,
  routeLocalCapture,
  unrouteLocalCapture,
  createLocalRecurringRule,
  deleteAndAnonymizeLocalData,
  exportAllLocalData,
  getFirstLaunchGuideDone,
  getLocalAllowlist,
  getLocalDigestSettings,
  getLocalHomeCurrency,
  getLocalIdentity,
  getLocalLocale,
  getOrCreateDefaultPersonalSpace,
  learnLocalMerchantRule,
  linkLocalIdentity,
  dropOutboxItem,
  getAppSetting,
  isPersonalSyncOn,
  retryOutboxItem,
  setAppSetting,
  listAllOutbox,
  pruneSyncedOutbox,
  listLocalBalanceLinks,
  listLocalBudgets,
  listLocalConsents,
  listFriendLinks,
  listLocalFriends,
  listFormerLocalGroupMembers,
  listLocalGroupMembers,
  listLocalGroups,
  listLocalLedgerEntries,
  listLocalMerchantRules,
  listLocalPersonalEntries,
  listLocalPersonalSpaces,
  listLocalRecurringRules,
  listLocalSupplementalCaptures,
  recordLocalConsent,
  removeLocalGroupMember,
  runDueRecurringRules,
  setLocalAllowlist,
  setFirstLaunchGuideDone,
  setLocalDigestSettings,
  setLocalHomeCurrency,
  setLocalLocale,
  toggleLocalRecurringRule,
  updateLocalGroupMode,
  updateLocalSupplementalCaptureDecision,
  deleteLocalSupplementalIgnored,
  upsertLocalSupplementalCapture,
  type PersonalEntryRecord,
  importLocally,
} from './src/data/localDb';
import {
  deleteAndAnonymizeRemoteAccount,
  flushOutboxToSupabase,
  watchSharedEntries,
  pullFromSupabase,
  setPersonalSync,
  keepMineForConflict,
  getCurrentSession,
  accountDisplayName,
  exchangeAuthCode,
  getSupabaseConfig,
  signOut,
  subscribeUnexpectedSignOut,
  publishRemoteBalanceLink,
  refreshRemoteBalanceLink,
} from './src/data/supabaseClient';
import {
  getAccountLogin,
  getMyProfile,
  getSharedPictures,
  isGoogleSignInOpen,
  NO_PROFILE,
  pullProfiles,
  removeMyPictures,
  saveProfile,
} from './src/data/account';
import { openBalanceLink } from './src/data/balanceLink';
import { clearPictures } from './src/data/pictures';
import { refreshServerTier } from './src/data/serverTier';
import { getGroupPhotos, pullGroupPhotos, saveGroupDetails } from './src/data/groupPhotos';
import { ImportScreen } from './src/screens/ImportScreen';
import { SetPasswordScreen } from './src/screens/SetPasswordScreen';
import { createSyncRunner } from './src/data/syncRunner';
import { applyPendingCaptureRoutes, syncNativeCaptureSettings } from './src/data/captureRoutes';
import { installGlobalErrorHandler, reportError } from './src/observability';
import { installSentry } from './src/sentry';
import { divitapCapture } from './src/native/divitapCapture';
import { AddExpenseScreen } from './src/screens/AddExpenseScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { PaywallScreen } from './src/screens/PaywallScreen';
import { plainMoney } from './src/utils/money';
import { joinCodeFrom } from './src/utils/joinLink';
import { friendsForView } from './src/utils/linkedFriends';
import { useEntitlements } from './src/entitlements/useEntitlements';
import { gateMessage, isBlocked, type GateKey } from './src/entitlements/usage';
import { CaptureHealthScreen } from './src/screens/CaptureHealthScreen';
import { CaptureOnboardingScreen } from './src/screens/CaptureOnboardingScreen';
import { ExpenseDetailScreen } from './src/screens/ExpenseDetailScreen';
import { FriendsScreen } from './src/screens/FriendsScreen';
import { GroupsScreen } from './src/screens/GroupsScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { InsightsScreen } from './src/screens/InsightsScreen';
import { OnboardingGuideScreen } from './src/screens/OnboardingGuideScreen';
import { PersonalSpacesScreen } from './src/screens/PersonalSpacesScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SettleUpScreen } from './src/screens/SettleUpScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import type { AppDataSnapshot, LastSync, MainTab, Route } from './src/types/navigation';

const LOCAL_USER_ID = LOCAL_PLACEHOLDER_USER_ID;
const LOCAL_USER_NAME = 'You';

const INITIAL_SNAPSHOT: AppDataSnapshot = {
  currentUserId: LOCAL_USER_ID,
  identityState: 'local',
  currentUserName: LOCAL_USER_NAME,
  authEmail: null,
  hasPassword: false,
  pendingEmail: null,
  profile: NO_PROFILE,
  pictures: {},
  groupPhotos: {},
  groups: [],
  groupMembers: [],
  formerMembers: [],
  friends: [],
  ledgerEntries: [],
  personalSpaces: [],
  personalEntries: [],
  consents: [],
  allowlist: [],
  pendingOutboxCount: 0,
  conflictOutboxCount: 0,
  conflictItems: [],
  failedItems: [],
  lastSync: null,
  captures: [],
  hasNotificationAccess: false,
  isDebugBuild: false,
  testPkgAllowed: false,
  signedConfigVersion: 0,
  locale: 'en',
  homeCurrency: detectDeviceDefaultCurrency(),
  isBatteryExempt: true,
  canDrawOverlays: false,
  debugLogs: [],
  budgets: [],
  recurringRules: [],
  personalRecurring: [],
  merchantRules: [],
  balanceLinks: [],
  digestSettings: { enabled: false, hour: 20 },
  personalSyncOn: false,
  routedCaptureIds: [],
  pendingPayments: [],
};

function parseCaptureIdFromUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const match = /[?&]captureId=([^&]+)/.exec(url);
  try {
    return match ? decodeURIComponent(match[1]) : undefined;
  } catch {
    return undefined; // a malformed link such as captureId=%
  }
}

installGlobalErrorHandler();
installSentry();

function DiviTapAppShell() {
  const { mode, setMode, colors, scheme, reduceMotion } = useTheme();
  const [routeStack, setRouteStack] = useState<Route[]>([{ name: 'tabs', tab: 'home' }]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [data, setData] = useState<AppDataSnapshot>(INITIAL_SNAPSHOT);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [undoOffer, setUndoOffer] = useState<UndoOffer | null>(null);
  const offerUndo = (offer: Omit<UndoOffer, 'id'>) => setUndoOffer((prev) => ({ ...offer, id: (prev?.id ?? 0) + 1 }));
  const closeUndo = useCallback((id: number) => setUndoOffer((prev) => (prev?.id === id ? null : prev)), []);
  /** The Item Box card being split, and where it was; it flies to Groups only once the split is saved. */
  const splitCard = useRef<{ captureId: string; from: FlightRect | null } | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const handledAuthCodesRef = useRef<Set<string>>(new Set());
  // The session ended without the user signing out (expired or revoked): Settings says so (Design 4).
  const [signedOutNotice, setSignedOutNotice] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const blurTarget = useRef<React.ComponentRef<typeof View>>(null);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const seenCaptureIdsRef = useRef<Set<string> | null>(null);
  const initialLaunchResolvedRef = useRef(false);

  const currentRoute = routeStack[routeStack.length - 1];
  const entitlements = useEntitlements(data, data.isDebugBuild);

  const syncRunnerRef = useRef<ReturnType<typeof createSyncRunner> | null>(null);

  const knownEntryIdsRef = useRef<Set<string>>(new Set());

  const refreshAll = useCallback(async (opts?: { fromSync?: boolean; news?: boolean }) => {
    try {
      const session = await getCurrentSession();
      const sessionUserId = session?.user?.id ?? null;
      let alias = await getLocalIdentity();
      if (sessionUserId && resolveCurrentIdentity(sessionUserId, alias).shouldLink) {
        alias = await linkLocalIdentity(sessionUserId);
      }
      const identity = resolveCurrentIdentity(sessionUserId, alias);
      const userId = identity.userId;
      const authEmail = session?.user?.email ?? null;
      const homeCurrency = await getLocalHomeCurrency();
      await getOrCreateDefaultPersonalSpace(userId, homeCurrency);
      await runDueRecurringRules(Date.now());
      await runDuePersonalRecurring();

      const profiles = await listLocalPersonalSpaces();
      await applyPendingCaptureRoutes(userId, homeCurrency, profiles.length === 1 ? profiles[0].id : null);

      const [
        rawGroups,
        rawGroupMembers,
        rawFormerMembers,
        rawFriends,
        rawLedgerEntries,
        rawPersonalSpaces,
        personalEntries,
        rawConsents,
        allowlist,
        outbox,
        locale,
        budgets,
        rawRecurringRules,
        merchantRules,
        balanceLinks,
        supplementalCaptures,
        digestSettings,
        firstLaunchGuideDone,
        routedCaptureIds,
        pendingPayments,
        personalRecurring,
      ] = await Promise.all([
        listLocalGroups(),
        listLocalGroupMembers(),
        listFormerLocalGroupMembers(),
        listLocalFriends(),
        listLocalLedgerEntries(),
        listLocalPersonalSpaces(),
        listLocalPersonalEntries(),
        listLocalConsents(),
        getLocalAllowlist(),
        listAllOutbox(),
        getLocalLocale(),
        listLocalBudgets(),
        listLocalRecurringRules(),
        listLocalMerchantRules(),
        listLocalBalanceLinks(),
        listLocalSupplementalCaptures(),
        getLocalDigestSettings(),
        getFirstLaunchGuideDone(),
        listRoutedCaptureIds(),
        listPendingPayments(),
        listLocalPersonalRecurring(),
      ]);

      const lastSync = await getAppSetting<LastSync>('last_sync');
      const personalSyncOn = await isPersonalSyncOn();
      const login = await getAccountLogin();
      const profile = sessionUserId ? await getMyProfile(sessionUserId) : NO_PROFILE;
      const groupPhotos = await getGroupPhotos();
      const shared = sessionUserId ? await getSharedPictures(sessionUserId) : {};

      // The one place placeholder ids become the linked account's id; every screen reads this snapshot.
      const groups = resolveIdFields(rawGroups, ['createdBy'], alias);
      const groupMembers = resolveIdFields(rawGroupMembers, ['userId'], alias);
      const formerMembers = resolveIdFields(rawFormerMembers, ['userId'], alias);
      const friends = friendsForView(resolveIdFields(rawFriends, ['ownerUserId'], alias), userId);
      const friendLinks = new Map((await listFriendLinks()).map((l) => [l.id, l]));
      // A split written for a member counts for the account that claimed that member (Design 3).
      const userIdByMemberId = new Map(
        [...formerMembers, ...groupMembers].filter((m) => m.userId).map((m) => [m.id, m.userId as string] as const)
      );
      const ledgerEntries = rawLedgerEntries.map((raw) => {
        const e = resolveClaimedMembers(resolveLedgerEntry(raw, alias), userIdByMemberId);
        const link = e.friendLinkId ? friendLinks.get(e.friendLinkId) : undefined;
        return link ? entryForView(e, link, userId) : e;
      });
      const personalSpaces = resolveIdFields(rawPersonalSpaces, ['ownerUserId'], alias);
      const consents = resolveIdFields(rawConsents, ['userId'], alias);
      const recurringRules = resolveIdFields(rawRecurringRules, ['createdBy', 'payerId', 'participantIds'], alias);

      syncNativeCaptureSettings({
        digestEnabled: digestSettings.enabled,
        homeCurrency,
        allowlist,
        userId,
        ledgerEntries,
        groups,
        groupMembers,
        friends,
      });

      const nativeCaptures = divitapCapture.getPendingInbox();
      const seenIds = new Set(nativeCaptures.map((c) => c.id));
      const mergedCaptures = [
        ...supplementalCaptures.filter((c) => !seenIds.has(c.id)),
        ...nativeCaptures,
      ].sort((a, b) => b.createdAtMs - a.createdAtMs);

      if (seenCaptureIdsRef.current === null) {
        // Seed baseline IDs on cold boot so existing items don't auto-pop modal over startup tests.
        seenCaptureIdsRef.current = new Set(mergedCaptures.map((c) => c.id));
      } else {
        for (const c of mergedCaptures) {
          seenCaptureIdsRef.current.add(c.id);
        }
      }

      if (opts?.news) {
        const nameOf = (id: string) =>
          [...groupMembers, ...formerMembers].find((m) => (m.userId ?? m.id) === id)?.displayName ?? friends.find((f) => f.id === id || f.friendUserId === id)?.displayName ?? t(locale, 'unknownMember');
        for (const e of settlementNews(knownEntryIdsRef.current, ledgerEntries, userId, Date.now())) {
          const gotPaid = e.splits.some((s) => s.participantId === userId);
          // A third member can record it too: then the sentence must not say that the receiver did.
          const text = gotPaid
            ? t(locale, 'noticePaidYou')
            : e.splits[0].participantId === e.createdBy
              ? t(locale, 'noticeYouPaid')
              : `${t(locale, 'settleIPaid')}: {amount}`;
          divitapCapture.postSettlementNotice(
            e.id,
            t(locale, 'noticeTitle'),
            text
              .replace('{name}', () => nameOf(gotPaid ? e.payers[0].participantId : e.splits[0].participantId))
              .replace('{amount}', () => plainMoney(e.amountMinor, e.currency))
          );
        }
      }
      knownEntryIdsRef.current = new Set(ledgerEntries.map((e) => e.id));

      setData({
        currentUserId: userId,
        identityState: identity.state,
        currentUserName: accountDisplayName(session) ?? LOCAL_USER_NAME,
        authEmail,
        ...login,
        profile,
        pictures: sessionUserId && profile.picture ? { ...shared, [sessionUserId]: profile.picture } : shared,
        groupPhotos,
        groups,
        groupMembers,
        formerMembers,
        friends,
        ledgerEntries,
        personalSpaces,
        personalEntries,
        consents,
        allowlist,
        pendingOutboxCount: outbox.filter((o) => o.status === 'PENDING').length,
        conflictOutboxCount: outbox.filter((o) => o.status === 'CONFLICT').length,
        // Only edits to groups, members and friends can be dropped safely; ledger rows are never discarded.
        failedItems: outbox.filter((o) => o.status === 'FAILED'),
        lastSync,
        personalSyncOn,
        conflictItems: outbox.filter((o) => o.status === 'CONFLICT' && o.entityType.endsWith('_update')),
        captures: mergedCaptures,
        hasNotificationAccess: divitapCapture.isNotificationAccessEnabled(),
        isDebugBuild: divitapCapture.isDebugBuild(),
        testPkgAllowed: divitapCapture.isTestPackageAllowed(),
        signedConfigVersion: divitapCapture.getParserConfigVersion(),
        locale,
        homeCurrency,
        isBatteryExempt: divitapCapture.isIgnoringBatteryOptimizations(),
        canDrawOverlays: divitapCapture.canDrawOverlays(),
        debugLogs: divitapCapture.getDebugLogs(),
        budgets,
        recurringRules,
        personalRecurring,
        merchantRules,
        balanceLinks,
        digestSettings,
        routedCaptureIds,
        pendingPayments,
      });

      if (!initialLaunchResolvedRef.current) {
        initialLaunchResolvedRef.current = true;
        const isFreshUser =
          !firstLaunchGuideDone &&
          !authEmail &&
          groups.length === 0 &&
          ledgerEntries.length === 0 &&
          personalEntries.length === 0 &&
          mergedCaptures.length === 0;
        if (isFreshUser) {
          setRouteStack((prev) => {
            const head = prev[0];
            if (head?.name === 'tabs' && head.focusedCaptureId) {
              return prev;
            }
            return [{ name: 'onboardingGuide' }];
          });
        }
      }
    } catch (err) {
      reportError(err, 'refreshAll');
      if (!initialLaunchResolvedRef.current) {
        initialLaunchResolvedRef.current = true;
        setRouteStack([{ name: 'onboardingGuide' }]);
        // Never start over silently: the data may still be there with a key this phone can no longer read.
        Alert.alert(
          'Your saved data could not be opened',
          'Nothing was deleted. Close DiviTap and open it again. If this keeps happening, do not clear the app data; use Settings > Report a bug first.'
        );
      }
    } finally {
      setBootReady(true);
    }
    // Every refresh (local write, foreground) asks for a sync; the runner keeps one in flight (Design 5).
    if (!opts?.fromSync) void syncRunnerRef.current?.request();
  }, []);

  if (!syncRunnerRef.current) {
    syncRunnerRef.current = createSyncRunner({
      run: async () => {
        let transient = 0;
        let error: string | null = null;
        // The first download on a phone is history, not news.
        const news = (await getAppSetting('last_sync')) !== null;
        try {
          transient += (await flushOutboxToSupabase()).transient;
          await pullFromSupabase();
          await pruneSyncedOutbox();
          // A missing picture must not make the whole sync look failed.
          await pullProfiles().catch((err: unknown) => reportError(err, 'pull-profiles'));
          await refreshServerTier().catch((err: unknown) => reportError(err, 'refresh-tier'));
          await pullGroupPhotos(await listLocalGroups()).catch((err: unknown) => reportError(err, 'pull-group-photos'));
        } catch (err) {
          transient += 1;
          // Server errors are plain objects ({ message, code }), not Error instances.
          const e = err as { message?: unknown; code?: unknown };
          error = typeof e?.message === 'string' ? e.message : JSON.stringify(err);
        }
        const session = await getCurrentSession();
        if (session) await setAppSetting('last_sync', { atMs: Date.now(), ok: transient === 0, error });
        await refreshAll({ fromSync: true, news });
        return { transient };
      },
    });
  }

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // While the app is open, fetch other members' changes every 30 s; otherwise they only arrive
  // when you reopen the app or change something yourself. Paused in the background.
  // The group or friend on screen is faster: see watchSharedEntries below.
  useEffect(() => {
    const id = setInterval(() => {
      if (AppState.currentState === 'active') void syncRunnerRef.current?.request();
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  const onTabs = currentRoute.name === 'tabs' ? currentRoute.tab : null;
  const openGroupId = onTabs === 'groups' ? selectedGroupId : null;
  const openFriendId = onTabs === 'friends' ? selectedFriendId : null;
  useEffect(() => {
    if (!data.authEmail || (!openGroupId && !openFriendId)) return;
    const pull = () => void syncRunnerRef.current?.request(true);
    return watchSharedEntries(openGroupId ? { groupId: openGroupId } : { friendId: openFriendId as string }, pull);
  }, [data.authEmail, openGroupId, openFriendId]);

  // Back online: send what is waiting now, without the wait a failed sync left behind.
  useEffect(() => {
    let online = true;
    const sub = Network.addNetworkStateListener(({ isConnected }) => {
      if (isConnected && !online && AppState.currentState === 'active') void syncRunnerRef.current?.request(true);
      online = isConnected !== false;
    });
    return () => sub.remove();
  }, []);

  useEffect(
    () =>
      subscribeUnexpectedSignOut(() => {
        setSignedOutNotice(true);
        void refreshAll();
      }),
    [refreshAll]
  );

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
  }, [refreshAll]);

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
  }, [refreshAll, handleAuthLink]);

  /** True (and opens the paywall) when the Free plan blocks this NEW action. Existing data is untouched. */
  const lockedOut = (key: GateKey): boolean => {
    if (!isBlocked(entitlements.tier, entitlements.usage, key)) return false;
    setRouteStack((prev) => [...prev, { name: 'paywall', reason: key }]);
    return true;
  };

  const navigate = (route: Route) => {
    // A new manual expense counts against the Free limit; confirming a capture or editing does not.
    if (route.name === 'addExpense' && !route.captureId && !route.editTarget && lockedOut('manualEntries')) return;
    setRouteStack((prev) => [...prev, route]);
  };

  const goBack = () => {
    setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const selectTab = (tab: MainTab) => {
    setSelectedGroupId(null);
    setSelectedFriendId(null);
    setRouteStack([{ name: 'tabs', tab }]);
  };

  // Android's back button and gesture. Registered once, so an open sheet, which registers later, is asked first.
  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    const action = backAction({
      depth: routeStack.length,
      tab: currentRoute.name === 'tabs' ? currentRoute.tab : null,
      detailOpen: currentRoute.name === 'tabs' && (currentRoute.tab === 'groups' ? selectedGroupId !== null : currentRoute.tab === 'friends' && selectedFriendId !== null),
    });
    if (action === 'exit') return false;
    if (action === 'pop') goBack();
    else if (action === 'home') selectTab('home');
    else {
      setSelectedGroupId(null);
      setSelectedFriendId(null);
    }
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => backRef.current());
    return () => sub.remove();
  }, []);

  const handleToggleTestPkg = (enabled: boolean) => {
    divitapCapture.setTestPackageAllowed(enabled);
    void refreshAll();
  };

  const applyCaptureDecisionEverywhere = async (
    captureId: string,
    decision: 'PERSONAL' | 'SHARED' | 'IGNORED' | 'UNREVIEWED'
  ) => {
    const updatedNative = divitapCapture.applyDecision(captureId, decision);
    if (!updatedNative) {
      await updateLocalSupplementalCaptureDecision(captureId, decision);
    }
  };

  /** Tells the person when a save failed, then rethrows so the screen stays open with what they typed. */
  const guard =
    <A extends unknown[], R>(context: string, action: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await action(...args);
      } catch (err) {
        reportError(err, context);
        const locale = dataRef.current.locale;
        Alert.alert(t(locale, 'saveFailedTitle'), t(locale, 'saveFailedBody'));
        throw err;
      }
    };

  /** For steps after the money record is saved: failing here must not look like the save failed. */
  const afterSave = async (context: string, action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (err) {
      reportError(err, context);
    }
  };

  /** Takes back what a capture became, then puts it in the Item box again. */
  const undoCapture = guard('undo-capture', async (captureId: string, takeBack: () => Promise<void>) => {
    await takeBack();
    await applyCaptureDecisionEverywhere(captureId, 'UNREVIEWED');
    await refreshAll();
  });

  const handleCapturePersonal = guard('capture-personal', async (capture: CaptureRecord) => {
    // With one profile there is nothing to choose. With several it waits under All Profiles.
    const only = data.personalSpaces.length === 1 ? data.personalSpaces[0] : null;
    if (only) await routeLocalCapture(capture.id, only.id, routeCapture({ ...capture, profileId: null, kind: undefined }, only.id));
    // Only now: a capture marked done without its record would be lost.
    await applyCaptureDecisionEverywhere(capture.id, 'PERSONAL');
    await afterSave('learn-merchant', () =>
      learnLocalMerchantRule({ merchant: capture.merchant, category: 'Captured', defaultDecision: 'PERSONAL' })
    );
    await refreshAll();
    offerUndo({
      message: 'undoPersonal',
      undo: () =>
        void undoCapture(capture.id, () => unrouteLocalCapture(capture.id)).catch(() => undefined),
    });
  });

  const handleCapturePerson = (capture: CaptureRecord) => {
    navigate({
      name: 'addExpense',
      captureId: capture.id,
      prefillAmountMinor: capture.amountMinor,
      prefillCurrency: capture.currency,
      prefillDescription: capture.merchant === 'Needs details' ? '' : capture.merchant,
      initialShareScope: 'friend',
    });
  };

  const handleCaptureShare = (capture: CaptureRecord) => {
    if (splitCard.current?.captureId === capture.id) splitCard.current.from = null;
    navigate({
      name: 'addExpense',
      captureId: capture.id,
      prefillAmountMinor: capture.amountMinor,
      prefillCurrency: capture.currency,
      prefillDescription: capture.merchant === 'Needs details' ? '' : capture.merchant,
      initialShareScope: 'group',
    });
  };

  // Trash "Delete" and "Clear all": removes ignored captures from the device for good (never rows in any other state).
  const handleCaptureDelete = (captureIds: string[]) => {
    void (async () => {
      divitapCapture.deleteIgnoredCaptures(captureIds);
      await deleteLocalSupplementalIgnored(captureIds);
      await refreshAll();
    })();
  };

  /** One payment from the Trash: it is only gone for good when the time to undo is over. */
  const handleCaptureDeleteOne = (captureId: string, onUndo: () => void) =>
    offerUndo({ message: 'undoDeleted', undo: onUndo, commit: () => handleCaptureDelete([captureId]) });

  const handleCaptureRestore = (captureId: string) => {
    void (async () => {
      await applyCaptureDecisionEverywhere(captureId, 'UNREVIEWED');
      await refreshAll();
    })();
  };

  const handleCaptureIgnore = async (captureId: string) => {
    await applyCaptureDecisionEverywhere(captureId, 'IGNORED');
    await refreshAll();
    offerUndo({ message: 'undoTrash', undo: () => handleCaptureRestore(captureId) });
  };

  const flyCapture = (capture: CaptureRecord, from: FlightRect | null, target: Flight['target']) =>
    new Promise<void>((resolve) => {
      if (reduceMotion) {
        resolve();
        return;
      }
      setFlight({
        capture,
        from,
        target,
        onDone: () => {
          setFlight(null);
          resolve();
        },
      });
    });

  const handleSaveExpense = guard('save-expense', async (entry: LedgerEntry, confirmedCaptureId?: string) => {
    await appendLocalLedgerEntry(entry);
    const card = splitCard.current?.captureId === confirmedCaptureId ? splitCard.current : null;
    const capture = card && dataRef.current.captures.find((c) => c.id === card.captureId);
    splitCard.current = null;
    await afterSave('after-save-expense', async () => {
      if (confirmedCaptureId) await applyCaptureDecisionEverywhere(confirmedCaptureId, 'SHARED');
      if (entry.description.trim()) {
        await learnLocalMerchantRule({
          merchant: entry.description,
          defaultDecision: 'SHARED',
          targetGroupId: entry.groupId ?? null,
        });
      }
    });
    // From Home the card lifts off where it was; from the split screen it flies once that screen closes.
    if (capture && card?.from) void flyCapture(capture, card.from, 'groups');
    await refreshAll();
    if (capture && !card?.from) void flyCapture(capture, null, 'groups');
    if (confirmedCaptureId) {
      offerUndo({
        message: 'undoShared',
        // The money record only grows: a DELETE entry cancels the expense.
        undo: () =>
          void undoCapture(confirmedCaptureId, () =>
            appendLocalLedgerEntry({
              ...entry,
              id: createUuidV4(),
              idempotencyKey: createUuidV4(),
              kind: 'DELETE',
              targetEntryId: entry.id,
              amountMinor: 0,
              payers: [],
              splits: [],
              version: entry.version + 1,
              createdAtMs: Date.now(),
            })
          ).catch(() => undefined),
      });
    }
  });

  const handleCreateRecurringRule = guard('save-recurring', async (rule: Omit<RecurringRule, 'id'>) => {
    await createLocalRecurringRule(rule);
    // Undo would cancel the expense but leave its repeats.
    setUndoOffer(null);
    await refreshAll();
  });

  const handleAppendLedger = guard('append-ledger', async (entry: LedgerEntry) => {
    await appendLocalLedgerEntry(entry);
    await refreshAll();
  });

  const handleSettle = guard('settle', async (entries: LedgerEntry[]) => {
    await appendLocalLedgerEntries(entries);
    await refreshAll();
  });

  const handleQuickAddFriend = guard('add-friend', async (displayName: string): Promise<string> => {
    const created = await createLocalFriend({
      ownerUserId: data.currentUserId,
      displayName,
    });
    await refreshAll();
    return created.id;
  });

  // "Sync now" skips the backoff wait but still shares a run already in flight.
  // I18nManager.isRTL only changes after a restart, so this and changeLocale agree on whether one is needed.
  useEffect(() => {
    applyLayoutDirection(data.locale);
  }, [data.locale]);

  const changeLocale = async (next: AppLocale) => {
    await setLocalLocale(next);
    await refreshAll();
    if (applyLayoutDirection(next)) {
      Alert.alert(t(next, 'languageRestartTitle'), t(next, 'languageRestartBody'));
    }
  };

  const handleSyncNow = () => syncRunnerRef.current?.request(true) ?? Promise.resolve();

  const handleDeleteAccount = async () => {
    if (data.authEmail) {
      await removeMyPictures();
      await deleteAndAnonymizeRemoteAccount(data.currentUserId);
    }
    await deleteAndAnonymizeLocalData();
    clearPictures();
    divitapCapture.clearInbox();
    await refreshAll();
  };

  const renderContent = () => {
    if (!bootReady) {
      return (
        <View style={styles.bootWrap} testID="boot-loading-skeleton">
          <SkeletonLoader lines={4} height={24} />
        </View>
      );
    }
    if (currentRoute.name === 'playground' && (__DEV__ || data.isDebugBuild)) {
      return <DesignPlayground onClose={goBack} />;
    }
    if (currentRoute.name === 'onboardingGuide') {
      const completeGuide = () => {
        void setFirstLaunchGuideDone(true);
        if (routeStack.length > 1) {
          goBack();
        } else {
          setRouteStack([{ name: 'welcome' }]);
        }
      };
      return (
        <OnboardingGuideScreen
          locale={data.locale}
          onChangeLocale={(next) => void changeLocale(next)}
          onSkip={completeGuide}
          onFinish={completeGuide}
        />
      );
    }
    if (currentRoute.name === 'welcome') {
      return (
        <WelcomeScreen
          locale={data.locale}
          themeMode={mode}
          isDebugBuild={data.isDebugBuild}
          onCreateAccount={() => navigate({ name: 'auth', initialMode: 'create' })}
          onSignIn={() => navigate({ name: 'auth', initialMode: 'signin' })}
          onContinueOffline={() => setRouteStack([{ name: 'tabs', tab: 'home' }])}
          onReplayGuide={() => navigate({ name: 'onboardingGuide' })}
          onChangeLocale={(next) => void changeLocale(next)}
          onChangeThemeMode={setMode}
          onOpenPlayground={
            __DEV__ || data.isDebugBuild ? () => navigate({ name: 'playground' }) : undefined
          }
        />
      );
    }
    if (currentRoute.name === 'setPassword') {
      return <SetPasswordScreen locale={data.locale} onDone={goBack} />;
    }

    if (currentRoute.name === 'auth') {
      return (
        <AuthScreen
          locale={data.locale}
          authEmail={data.authEmail}
          initialMode={currentRoute.initialMode}
          linkExpired={currentRoute.linkExpired}
          notice={currentRoute.notice}
          hasPassword={data.hasPassword}
          pendingEmail={data.pendingEmail}
          hasNotificationAccess={data.hasNotificationAccess}
          isDebugBuild={data.isDebugBuild}
          onAuthChanged={refreshAll}
          onOpenCaptureOnboarding={() => navigate({ name: 'captureOnboarding' })}
          onOpenPlayground={
            __DEV__ || data.isDebugBuild ? () => navigate({ name: 'playground' }) : undefined
          }
          onBack={goBack}
        />
      );
    }
    if (currentRoute.name === 'importData') {
      return (
        <ImportScreen
          data={data}
          onImport={async (plan, target) => {
            await importLocally(plan, target);
            await refreshAll();
            void handleSyncNow();
          }}
          onBack={goBack}
        />
      );
    }
    if (currentRoute.name === 'captureOnboarding') {
      const latestConsent = data.consents.find((c) => c.consentType === 'notification_capture');
      return (
        <CaptureOnboardingScreen
          locale={data.locale}
          hasNotificationAccess={data.hasNotificationAccess}
          isBatteryExempt={data.isBatteryExempt}
          canDrawOverlays={data.canDrawOverlays}
          consentGranted={latestConsent?.granted ?? false}
          onSaveConsent={guard('onSaveConsent', async (granted) => {
            await recordLocalConsent(data.currentUserId, 'notification_capture', granted);
            await refreshAll();
          })}
          onOpenSystemSettings={() => divitapCapture.openNotificationAccessSettings()}
          onOpenAppDetailsSettings={() => divitapCapture.openAppDetailsSettings()}
          onRequestBatteryExemption={() => divitapCapture.requestIgnoreBatteryOptimizations()}
          onOpenOverlaySettings={() => divitapCapture.openOverlaySettings()}
          onBack={goBack}
        />
      );
    }
    if (currentRoute.name === 'captureHealth') {
      return (
        <CaptureHealthScreen
          data={data}
          onQueueParsedCapture={guard('onQueueParsedCapture', async (parsed) => {
            await upsertLocalSupplementalCapture(parsed);
            await refreshAll();
          })}
          onToggleAllowlistPkg={guard('onToggleAllowlistPkg', async (pkg, enabled) => {
            const next = new Set(data.allowlist);
            if (enabled) next.add(pkg);
            else next.delete(pkg);
            const arr = Array.from(next);
            await setLocalAllowlist(arr);
            divitapCapture.setAllowlist(arr);
            await refreshAll();
          })}
          onClearDebugLogs={guard('onClearDebugLogs', async () => {
            divitapCapture.clearDebugLogs();
            await refreshAll();
          })}
          onRefreshCaptures={refreshAll}
          onOpenSystemSettings={() => divitapCapture.openNotificationAccessSettings()}
          onBack={goBack}
        />
      );
    }
    if (currentRoute.name === 'insights') {
      return (
        <InsightsScreen
          spaceId={currentRoute.spaceId}
          data={data}
          onBack={goBack}
          chartLocked={!entitlements.hasFeature('chartView')}
          onUpgrade={() => navigate({ name: 'paywall', reason: 'chartView' })}
        />
      );
    }
    if (currentRoute.name === 'paywall') {
      return <PaywallScreen entitlements={entitlements} reason={currentRoute.reason} onClose={goBack} />;
    }
    if (currentRoute.name === 'addExpense') {
      return (
        <AddExpenseScreen
          data={data}
          captureId={currentRoute.captureId}
          prefillAmountMinor={currentRoute.prefillAmountMinor}
          prefillCurrency={currentRoute.prefillCurrency}
          prefillDescription={currentRoute.prefillDescription}
          defaultGroupId={currentRoute.defaultGroupId}
          defaultFriendId={currentRoute.defaultFriendId}
          initialShareScope={currentRoute.initialShareScope}
          editTarget={currentRoute.editTarget}
          onQuickAddFriend={handleQuickAddFriend}
          onSaveExpense={handleSaveExpense}
          onCreateRecurringRule={handleCreateRecurringRule}
          onBack={goBack}
        />
      );
    }
    if (currentRoute.name === 'expenseDetail') {
      return (
        <ExpenseDetailScreen
          data={data}
          rootEntryId={currentRoute.rootEntryId}
          onAppendEntry={handleAppendLedger}
          onNavigate={navigate}
          onBack={goBack}
        />
      );
    }
    if (currentRoute.name === 'settleUp') {
      return (
        <SettleUpScreen
          data={data}
          groupId={currentRoute.groupId}
          friendId={currentRoute.friendId}
          initialFromId={currentRoute.fromId}
          initialToId={currentRoute.toId}
          suggestedAmountMinor={currentRoute.suggestedAmountMinor}
          initialCurrency={currentRoute.currency}
          editTarget={currentRoute.editTarget}
          onSave={handleSettle}
          // A corrected payment has a new id, so its old page is left too.
          onSaved={() => setRouteStack((prev) => prev.slice(0, Math.max(1, prev.length - (currentRoute.editTarget ? 2 : 1))))}
          onBack={goBack}
        />
      );
    }

    const activeTab: MainTab = currentRoute.name === 'tabs' ? currentRoute.tab : 'home';
    switch (activeTab) {
      case 'home':
        return (
          <HomeScreen
            data={data}
            focusedCaptureId={
              currentRoute.name === 'tabs' ? currentRoute.focusedCaptureId : undefined
            }
            onRefresh={() => void refreshAll()}
            onToggleTestPkg={handleToggleTestPkg}
            onCapturePersonal={handleCapturePersonal}
            onFly={flyCapture}
            onSplitOpened={(captureId, from) => {
              splitCard.current = { captureId, from };
            }}
            onCapturePerson={handleCapturePerson}
            onCaptureShare={handleCaptureShare}
            onCaptureIgnore={handleCaptureIgnore}
            onCaptureRestore={handleCaptureRestore}
            onCaptureDelete={handleCaptureDelete}
            onCaptureDeleteOne={handleCaptureDeleteOne}
            onChangeHomeCurrency={guard('onChangeHomeCurrency', async (cur) => {
              await setLocalHomeCurrency(cur);
              divitapCapture.setFallbackCurrency(cur);
              await refreshAll();
            })}
            onSaveCaptureExpense={(entry, captureId) => handleSaveExpense(entry, captureId)}
            onNavigate={navigate}
            onSyncNow={() => void handleSyncNow()}
            captureLimitMessage={
              entitlements.canUse('captureNotifications').allowed
                ? undefined
                : gateMessage('captureNotifications', entitlements.tier)
            }
          />
        );
      case 'groups':
        return (
          <GroupsScreen
            data={data}
            joinCode={joinCode}
            onJoinClosed={() => setJoinCode(null)}
            chartsLocked={!entitlements.hasFeature('chartView')}
            onJoined={async () => {
              setJoinCode(null);
              await refreshAll();
            }}
            selectedGroupId={selectedGroupId}
            onSelectGroup={setSelectedGroupId}
            onQuickAddExpense={(entry) => (lockedOut('manualEntries') ? Promise.resolve() : handleSaveExpense(entry))}
            onCreateGroup={guard('onCreateGroup', async (name, extraMemberNames, groupMode, tripCurrency) => {
              await createLocalGroup({
                name,
                createdBy: data.currentUserId,
                ownerDisplayName: data.currentUserName,
                extraMemberNames,
                groupMode,
                tripCurrency,
              });
              await refreshAll();
            })}
            onUpdateGroupMode={guard('onUpdateGroupMode', async (groupId, groupMode, tripCurrency) => {
              await updateLocalGroupMode(groupId, groupMode, tripCurrency);
              await refreshAll();
            })}
            onAddMember={guard('onAddMember', async (groupId, displayName) => {
              await addLocalGroupMember(groupId, displayName);
              await refreshAll();
            })}
            onRemoveMember={guard('onRemoveMember', async (memberId) => {
              await removeLocalGroupMember(memberId);
              await refreshAll();
            })}
            onArchiveGroup={guard('onArchiveGroup', async (groupId) => {
              await archiveLocalGroup(groupId);
              await refreshAll();
            })}
            onUnarchiveGroup={guard('onUnarchiveGroup', async (groupId) => {
              await unarchiveLocalGroup(groupId);
              await refreshAll();
            })}
            onCreateBalanceLink={guard('onCreateBalanceLink', async (params) => {
              const link = await openBalanceLink(params, {
                publish: (made) =>
                  publishRemoteBalanceLink({
                    id: made.id,
                    shareToken: made.shareToken,
                    ownerUserId: data.currentUserId,
                    groupId: made.groupId,
                    title: made.title,
                    currency: made.currency,
                    summary: [...params.summary],
                  }),
                refresh: refreshRemoteBalanceLink,
              });
              await refreshAll();
              return link.shareToken;
            })}
            onToggleRecurringRule={guard('onToggleRecurringRule', async (id, active) => {
              await toggleLocalRecurringRule(id, active);
              await refreshAll();
            })}
            onRunDueRecurring={guard('onRunDueRecurring', async () => {
              const count = await runDueRecurringRules(Date.now());
              await refreshAll();
              return count;
            })}
            onEditGroup={async (group, change) => {
              await saveGroupDetails(group, change);
              await refreshAll();
            }}
            onSettle={handleSettle}
            onNavigate={navigate}
          />
        );
      case 'friends':
        return (
          <FriendsScreen
            data={data}
            selectedFriendId={selectedFriendId}
            onSelectFriend={setSelectedFriendId}
            onSettle={handleSettle}
            onAddFriend={guard('onAddFriend', async (displayName, placeholderEmail) => {
              await createLocalFriend({
                ownerUserId: data.currentUserId,
                displayName,
                placeholderEmail,
              });
              await refreshAll();
            })}
            onRemoveFriend={guard('onRemoveFriend', async (friendId) => {
              const theirs = data.friends.find((f) => f.id === friendId)?.ownerUserId !== data.currentUserId;
              await removeLocalFriend(friendId, theirs ? 'friend' : 'owner');
              await refreshAll();
            })}
            onClaimFriend={guard('onClaimFriend', async (friendId, email) => {
              await claimLocalFriend(friendId, email);
              await refreshAll();
            })}
            onNavigate={navigate}
          />
        );
      case 'personal':
        return (
          <PersonalSpacesScreen
            data={data}
            onAddPersonalEntry={guard('onAddPersonalEntry', async (entry: PersonalEntryRecord) => {
              if (lockedOut('manualEntries')) return;
              await appendLocalPersonalEntry(entry);
              await refreshAll();
            })}
            onCreateSpace={guard('onCreateSpace', async (name, currency, kind) => {
              if (lockedOut('personalProfiles')) return;
              await createLocalPersonalSpace(data.currentUserId, name, currency, kind);
              await refreshAll();
            })}
            onRouteCapture={guard('onRouteCapture', async (captureId, spaceId, entry, repeat) => {
              await routeLocalCapture(captureId, spaceId, entry, repeat);
              await refreshAll();
            })}
            onEditEntry={guard('onEditEntry', async (entry, repeat, rule) => {
              await updateLocalPersonalEntry(entry, repeat, rule);
              await refreshAll();
            })}
            onDeleteSpace={guard('onDeleteSpace', async (spaceId) => {
              await deleteLocalPersonalSpace(spaceId);
              await refreshAll();
            })}
            budgetActions={{
              onSaveBudget: guard('onSaveBudget', async (budget) => {
                await upsertLocalBudget(budget);
                await refreshAll();
              }),
              onDeleteBudget: guard('onDeleteBudget', async (id) => {
                await deleteLocalBudget(id);
                await refreshAll();
              }),
              onMarkPaidBack: guard('onMarkPaidBack', async (entry) => {
                const rule = personalRuleFor(entry, data.personalRecurring) ?? null;
                await updateLocalPersonalEntry({ ...entry, reimbursementStatus: 'reimbursed' }, rule?.frequency ?? null, rule);
                await refreshAll();
              }),
            }}
            onCapturePayment={guard('onCapturePayment', async (payment) => {
              await addPendingPayment(payment);
              await refreshAll();
            })}
            onRoutePending={guard('onRoutePending', async (pendingId, spaceId, entry) => {
              await routePendingPayment(pendingId, spaceId, entry);
              await refreshAll();
            })}
            onOpenInsights={(spaceId) => navigate({ name: 'insights', spaceId })}
          />
        );
      case 'settings':
        return (
          <SettingsScreen
            data={data}
            signedOutNotice={signedOutNotice && !data.authEmail}
            onRetryFailed={guard('onRetryFailed', async (id) => {
              await retryOutboxItem(id);
              await handleSyncNow();
            })}
            onResolveConflict={guard('onResolveConflict', async (item, choice) => {
              if (choice === 'mine') await keepMineForConflict(item);
              else await dropOutboxItem(item.id);
              await refreshAll();
            })}
            onToggleAllowlistPkg={guard('onToggleAllowlistPkg', async (pkg, enabled) => {
              const next = new Set(data.allowlist);
              if (enabled) next.add(pkg);
              else next.delete(pkg);
              const arr = Array.from(next);
              await setLocalAllowlist(arr);
              divitapCapture.setAllowlist(arr);
              await refreshAll();
            })}
            onToggleTestPkg={handleToggleTestPkg}
            onSyncNow={handleSyncNow}
            onTogglePersonalSync={async (on) => {
              await setPersonalSync(on);
              await afterSave('personal-sync-consent', () => recordLocalConsent(data.currentUserId, 'personal_sync', on));
              await refreshAll();
              if (on) void handleSyncNow();
            }}
            onExportData={exportAllLocalData}
            onDeleteAccount={handleDeleteAccount}
            onChangeLocale={changeLocale}
            onChangeHomeCurrency={guard('onChangeHomeCurrency', async (cur) => {
              await setLocalHomeCurrency(cur);
              divitapCapture.setFallbackCurrency(cur);
              await refreshAll();
            })}
            onToggleDigestMode={guard('onToggleDigestMode', async (enabled) => {
              await setLocalDigestSettings({ enabled, hour: data.digestSettings.hour });
              divitapCapture.setDigestModeEnabled(enabled);
              await refreshAll();
            })}
            onSaveProfile={async (change) => {
              await saveProfile(change);
              await refreshAll();
              void handleSyncNow(); // brings the new name into the groups on this phone
            }}
            onNavigate={navigate}
          />
        );
    }
  };


  const showNav = bootReady && currentRoute.name === 'tabs';
  return (
    <View style={[styles.body, { backgroundColor: colors.background }]}>
      <BlurTargetView ref={blurTarget} style={styles.body}>
        <AppBackdrop />
        <SafeAreaView style={[styles.safe, showNav && styles.underNav]}>
          <View style={styles.body}>{renderContent()}</View>
        </SafeAreaView>
      </BlurTargetView>
      {showNav ? (
        <BlurTargetContext.Provider value={blurTarget}>
          <BottomNav activeTab={currentRoute.tab} locale={data.locale} onSelectTab={selectTab} />
        </BlurTargetContext.Provider>
      ) : null}
      {flight ? <CaptureFlight key={flight.capture.id} flight={flight} rules={data.merchantRules} /> : null}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <BottomSheetHost />
      {undoOffer ? <UndoBar key={undoOffer.id} offer={undoOffer} locale={data.locale} onClose={closeUndo} /> : null}
    </View>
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
  bootWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: tokens.spacing.lg,
  },
});
