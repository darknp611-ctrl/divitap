import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  Alert,
  AppState,
  Linking,
  Platform,
  SafeAreaView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  DEFAULT_EXCHANGE_RATE_MICROS,
  detectDeviceDefaultCurrency,
  LOCAL_PLACEHOLDER_USER_ID,
  parseAuthUrl,
  parseSplitwiseCsv,
  resolveCurrentIdentity,
  resolveIdFields,
  resolveClaimedMembers,
  resolveLedgerEntry,
  splitEqual,
  type AuthLink,
  type BudgetRule,
  type CaptureRecord,
  type LedgerEntry,
  type RecurringRule,
} from '@divitap/core';
import { Amount, BottomSheet, BottomSheetHost, Button, DesignPlayground, SkeletonLoader, ThemeProvider, tokens, useTheme } from '@divitap/ui';
import { t, type AppLocale } from './src/i18n';
import { applyLayoutDirection } from './src/i18n/direction';
import { BottomNav } from './src/components/BottomNav';
import {
  addLocalGroupMember,
  appendLocalLedgerEntry,
  appendLocalPersonalEntry,
  archiveLocalGroup,
  claimLocalFriend,
  removeLocalFriend,
  createLocalBalanceLink,
  createLocalFriend,
  createLocalGroup,
  createLocalPersonalSpace,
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
  retryOutboxItem,
  setAppSetting,
  listAllOutbox,
  listLocalBalanceLinks,
  listLocalBudgets,
  listLocalConsents,
  listLocalFriends,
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
  revokeLocalBalanceLink,
  runDueRecurringRules,
  setLocalAllowlist,
  setFirstLaunchGuideDone,
  setLocalDigestSettings,
  setLocalHomeCurrency,
  setLocalLocale,
  toggleLocalRecurringRule,
  updateLocalGroupMode,
  updateLocalSupplementalCaptureDecision,
  updatePersonalReimbursementStatus,
  upsertLocalBudget,
  upsertLocalSupplementalCapture,
  type PersonalEntryRecord,
} from './src/data/localDb';
import {
  deleteAndAnonymizeRemoteAccount,
  flushOutboxToSupabase,
  pullFromSupabase,
  keepMineForConflict,
  getCurrentSession,
  accountDisplayName,
  exchangeAuthCode,
  getSupabaseConfig,
  signOut,
  subscribeUnexpectedSignOut,
  publishRemoteBalanceLink,
} from './src/data/supabaseClient';
import { SetPasswordScreen } from './src/screens/SetPasswordScreen';
import { createSyncRunner } from './src/data/syncRunner';
import { divitapCapture } from './src/native/divitapCapture';
import { AddExpenseScreen } from './src/screens/AddExpenseScreen';
import { AuthScreen } from './src/screens/AuthScreen';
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
import { createUuidV4, currentMonthKey } from './src/utils/formatting';

const LOCAL_USER_ID = LOCAL_PLACEHOLDER_USER_ID;
const LOCAL_USER_NAME = 'You';

const INITIAL_SNAPSHOT: AppDataSnapshot = {
  currentUserId: LOCAL_USER_ID,
  identityState: 'local',
  currentUserName: LOCAL_USER_NAME,
  authEmail: null,
  groups: [],
  groupMembers: [],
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
  merchantRules: [],
  balanceLinks: [],
  digestSettings: { enabled: false, hour: 20 },
};

function parseCaptureIdFromUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const match = /[?&]captureId=([^&]+)/.exec(url);
  return match ? decodeURIComponent(match[1]) : undefined;
}

function DiviTapAppShell() {
  const { mode, setMode, colors, scheme } = useTheme();
  const [routeStack, setRouteStack] = useState<Route[]>([{ name: 'tabs', tab: 'home' }]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [data, setData] = useState<AppDataSnapshot>(INITIAL_SNAPSHOT);
  const dataRef = useRef(data);
  dataRef.current = data;
  const handledAuthCodesRef = useRef<Set<string>>(new Set());
  // The session ended without the user signing out (expired or revoked): Settings says so (Design 4).
  const [signedOutNotice, setSignedOutNotice] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const [activePopupCaptureId, setActivePopupCaptureId] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const dismissedPopupIdsRef = useRef<Set<string>>(new Set());
  const seenCaptureIdsRef = useRef<Set<string> | null>(null);
  const initialLaunchResolvedRef = useRef(false);

  const currentRoute = routeStack[routeStack.length - 1];

  const syncRunnerRef = useRef<ReturnType<typeof createSyncRunner> | null>(null);

  const refreshAll = useCallback(async (opts?: { fromSync?: boolean }) => {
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
      const defaultSpace = await getOrCreateDefaultPersonalSpace(userId, homeCurrency);
      await runDueRecurringRules(Date.now());

      if (divitapCapture.isAvailable()) {
        const routeCmds = divitapCapture.getPendingRouteCommands();
        for (const cmd of routeCmds) {
          if (cmd.targetType === 'personal') {
            await appendLocalPersonalEntry({
              id: createUuidV4(),
              idempotencyKey: `capture-route-${cmd.captureId}`,
              spaceId: defaultSpace.id,
              amountMinor: cmd.amountMinor,
              currency: cmd.currency,
              category: 'Captured',
              merchant: cmd.merchant,
              monthKey: currentMonthKey(cmd.createdAtMs),
              isReimbursable: false,
              reimbursementStatus: 'none',
              isMonthClosing: false,
              createdAtMs: cmd.createdAtMs,
            });
            await learnLocalMerchantRule({
              merchant: cmd.merchant,
              category: 'Captured',
              defaultDecision: 'PERSONAL',
            });
          } else if (cmd.targetId && cmd.amountMinor > 0) {
            let pIds: string[] = [];
            try {
              pIds = JSON.parse(cmd.participantIdsJson) as string[];
            } catch {
              pIds = [];
            }
            const uniqueParticipants = Array.from(new Set([userId, ...pIds]));
            if (uniqueParticipants.length >= 2) {
              await appendLocalLedgerEntry({
                id: createUuidV4(),
                idempotencyKey: `capture-route-${cmd.captureId}`,
                kind: 'EXPENSE',
                groupId: cmd.targetType === 'group' ? cmd.targetId : null,
                friendLinkId: cmd.targetType === 'friend' ? cmd.targetId : null,
                createdBy: userId,
                amountMinor: cmd.amountMinor,
                currency: cmd.currency,
                exchangeRateMicros: DEFAULT_EXCHANGE_RATE_MICROS,
                baseCurrency: homeCurrency,
                splitType: 'equal',
                payers: [{ participantId: userId, paidMinor: cmd.amountMinor }],
                splits: splitEqual(cmd.amountMinor, uniqueParticipants),
                description: cmd.merchant,
                version: 1,
                createdAtMs: cmd.createdAtMs,
              });
              await learnLocalMerchantRule({
                merchant: cmd.merchant,
                category: 'Shared',
                defaultDecision: 'SHARED',
                targetGroupId: cmd.targetType === 'group' ? cmd.targetId : null,
              });
            }
          }
          divitapCapture.ackRouteCommand(cmd.id);
        }
      }

      const [
        rawGroups,
        rawGroupMembers,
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
      ] = await Promise.all([
        listLocalGroups(),
        listLocalGroupMembers(),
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
      ]);

      const lastSync = await getAppSetting<LastSync>('last_sync');

      // The one place placeholder ids become the linked account's id; every screen reads this snapshot.
      const groups = resolveIdFields(rawGroups, ['createdBy'], alias);
      const groupMembers = resolveIdFields(rawGroupMembers, ['userId'], alias);
      const friends = resolveIdFields(rawFriends, ['ownerUserId'], alias);
      // A split written for a member counts for the account that claimed that member (Design 3).
      const userIdByMemberId = new Map(
        groupMembers.filter((m) => m.userId).map((m) => [m.id, m.userId as string] as const)
      );
      const ledgerEntries = rawLedgerEntries.map((e) =>
        resolveClaimedMembers(resolveLedgerEntry(e, alias), userIdByMemberId)
      );
      const personalSpaces = resolveIdFields(rawPersonalSpaces, ['ownerUserId'], alias);
      const consents = resolveIdFields(rawConsents, ['userId'], alias);
      const recurringRules = resolveIdFields(rawRecurringRules, ['createdBy', 'payerId', 'participantIds'], alias);

      if (divitapCapture.isAvailable()) {
        divitapCapture.setDigestModeEnabled(digestSettings.enabled);
        divitapCapture.setFallbackCurrency(homeCurrency);
        divitapCapture.setAllowlist(allowlist);
        const groupUsage = new Map<string, number>();
        const friendUsage = new Map<string, number>();
        for (const entry of ledgerEntries) {
          if (entry.kind === 'DELETE') continue;
          if (entry.groupId) {
            groupUsage.set(entry.groupId, (groupUsage.get(entry.groupId) ?? 0) + 1);
          }
          if (entry.friendLinkId) {
            friendUsage.set(entry.friendLinkId, (friendUsage.get(entry.friendLinkId) ?? 0) + 1);
          }
        }
        const sortedGroups = [...groups]
          .filter((g) => !g.archivedAt)
          .sort((a, b) => (groupUsage.get(b.id) ?? 0) - (groupUsage.get(a.id) ?? 0));
        const sortedFriends = [...friends].sort(
          (a, b) => (friendUsage.get(b.id) ?? 0) - (friendUsage.get(a.id) ?? 0)
        );
        const routingTargets = [
          ...sortedGroups.map((g) => ({
            id: g.id,
            name: g.name,
            kind: 'group' as const,
            participantIds: groupMembers
              .filter((m) => m.groupId === g.id)
              .map((m) => m.userId ?? m.id),
          })),
          ...sortedFriends.map((f) => ({
            id: f.id,
            name: f.displayName,
            kind: 'friend' as const,
            participantIds: [userId, f.id],
          })),
        ];
        divitapCapture.setRoutingTargets(routingTargets);
      }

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
        const newlyArrived = mergedCaptures.find(
          (c) =>
            c.decision === 'UNREVIEWED' &&
            !seenCaptureIdsRef.current?.has(c.id) &&
            !dismissedPopupIdsRef.current.has(c.id)
        );
        for (const c of mergedCaptures) {
          seenCaptureIdsRef.current.add(c.id);
        }
        if (newlyArrived) {
          setActivePopupCaptureId(newlyArrived.id);
        }
      }

      setData({
        currentUserId: userId,
        identityState: identity.state,
        currentUserName: accountDisplayName(session) ?? LOCAL_USER_NAME,
        authEmail,
        groups,
        groupMembers,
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
        merchantRules,
        balanceLinks,
        digestSettings,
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
      console.error('[DiviTap] refreshAll failed:', err);
      if (!initialLaunchResolvedRef.current) {
        initialLaunchResolvedRef.current = true;
        setRouteStack([{ name: 'onboardingGuide' }]);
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
        try {
          transient += (await flushOutboxToSupabase()).transient;
          await pullFromSupabase();
        } catch (err) {
          transient += 1;
          // Server errors are plain objects ({ message, code }), not Error instances.
          const e = err as { message?: unknown; code?: unknown };
          error = typeof e?.message === 'string' ? e.message : JSON.stringify(err);
        }
        const session = await getCurrentSession();
        if (session) await setAppSetting('last_sync', { atMs: Date.now(), ok: transient === 0, error });
        await refreshAll({ fromSync: true });
        return { transient };
      },
    });
  }

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // While the app is open, fetch other members' changes every 30 s; otherwise they only arrive
  // when you reopen the app or change something yourself. Paused in the background.
  // shortcut: polling, not Supabase Realtime; switch to Realtime if the request volume matters.
  useEffect(() => {
    const id = setInterval(() => {
      if (AppState.currentState === 'active') void syncRunnerRef.current?.request();
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(
    () =>
      subscribeUnexpectedSignOut(() => {
        setSignedOutNotice(true);
        void refreshAll();
      }),
    [refreshAll]
  );

  useEffect(() => {
    const unsubNative = divitapCapture.subscribeCaptureEvents((captureId) => {
      if (captureId && !dismissedPopupIdsRef.current.has(captureId)) {
        setActivePopupCaptureId(captureId);
      }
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
      const join = /^divitap:\/\/join\/([A-Za-z0-9-]+)/.exec(url ?? '');
      if (join) {
        setJoinCode(join[1]);
        setSelectedGroupId(null);
        setRouteStack([{ name: 'tabs', tab: 'groups' }]);
        return;
      }
      const focusedCaptureId = parseCaptureIdFromUrl(url);
      if (focusedCaptureId) {
        setRouteStack([{ name: 'tabs', tab: 'home', focusedCaptureId }]);
        setActivePopupCaptureId(focusedCaptureId);
        void refreshAll();
      }
    };
    void Linking.getInitialURL().then(openCaptureUrl);
    const linkSub = Linking.addEventListener('url', ({ url }) => openCaptureUrl(url));
    return () => {
      unsubNative();
      appStateSub.remove();
      linkSub.remove();
    };
  }, [refreshAll]);

  // A reset or confirmation link (Design 4). Codes are remembered so a remount never re-uses one.
  const handleAuthLink = async (link: AuthLink) => {
    const expired = () =>
      setRouteStack([{ name: 'tabs', tab: 'settings' }, { name: 'auth', initialMode: 'signin', linkExpired: true }]);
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
  };

  const navigate = (route: Route) => {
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

  const handleToggleTestPkg = (enabled: boolean) => {
    divitapCapture.setTestPackageAllowed(enabled);
    void refreshAll();
  };

  const applyCaptureDecisionEverywhere = async (
    captureId: string,
    decision: 'PERSONAL' | 'SHARED' | 'IGNORED'
  ) => {
    const updatedNative = divitapCapture.applyDecision(captureId, decision);
    if (!updatedNative) {
      await updateLocalSupplementalCaptureDecision(captureId, decision);
    }
  };

  const handleCapturePersonal = async (capture: CaptureRecord) => {
    await applyCaptureDecisionEverywhere(capture.id, 'PERSONAL');
    const space = await getOrCreateDefaultPersonalSpace(data.currentUserId, capture.currency);
    await appendLocalPersonalEntry({
      id: createUuidV4(),
      idempotencyKey: `personal-capture-${capture.id}`,
      spaceId: space.id,
      amountMinor: capture.amountMinor,
      currency: capture.currency,
      category: 'Captured',
      merchant: capture.merchant,
      monthKey: currentMonthKey(capture.createdAtMs),
      isReimbursable: false,
      reimbursementStatus: 'none',
      isMonthClosing: false,
      createdAtMs: Date.now(),
    });
    await learnLocalMerchantRule({
      merchant: capture.merchant,
      category: 'Captured',
      defaultDecision: 'PERSONAL',
    });
    await refreshAll();
  };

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
    navigate({
      name: 'addExpense',
      captureId: capture.id,
      prefillAmountMinor: capture.amountMinor,
      prefillCurrency: capture.currency,
      prefillDescription: capture.merchant === 'Needs details' ? '' : capture.merchant,
      initialShareScope: 'group',
    });
  };

  const handleCaptureIgnore = (captureId: string) => {
    void (async () => {
      await applyCaptureDecisionEverywhere(captureId, 'IGNORED');
      await refreshAll();
    })();
  };

  const handleSaveExpense = async (entry: LedgerEntry, confirmedCaptureId?: string) => {
    await appendLocalLedgerEntry(entry);
    if (confirmedCaptureId) {
      await applyCaptureDecisionEverywhere(confirmedCaptureId, 'SHARED');
    }
    if (entry.description.trim()) {
      await learnLocalMerchantRule({
        merchant: entry.description,
        category: 'Shared',
        defaultDecision: 'SHARED',
        targetGroupId: entry.groupId ?? null,
      });
    }
    await refreshAll();
  };

  const handleCreateRecurringRule = async (rule: Omit<RecurringRule, 'id'>) => {
    await createLocalRecurringRule(rule);
    await refreshAll();
  };

  const handleImportSplitwiseCsv = async (
    groupId: string,
    csvText: string
  ): Promise<{ imported: number; warnings: string[] }> => {
    const parsed = parseSplitwiseCsv(csvText, data.homeCurrency);
    const existingMembers = data.groupMembers.filter((m) => m.groupId === groupId);
    const idByName = new Map<string, string>();
    idByName.set(data.currentUserName.toLowerCase(), data.currentUserId);
    idByName.set('you', data.currentUserId);
    for (const m of existingMembers) {
      idByName.set(m.displayName.trim().toLowerCase(), m.userId ?? m.id);
    }

    for (const pName of parsed.participantNames) {
      const key = pName.trim().toLowerCase();
      if (!idByName.has(key)) {
        const added = await addLocalGroupMember(groupId, pName);
        idByName.set(key, added.userId ?? added.id);
      }
    }

    let imported = 0;
    for (const exp of parsed.expenses) {
      const mapId = (name: string) => idByName.get(name.trim().toLowerCase()) ?? name;
      const createdAtMs = Date.parse(exp.dateIso) || Date.now();
      await appendLocalLedgerEntry({
        id: createUuidV4(),
        idempotencyKey: `splitwise-${groupId}-${exp.rowNumber}-${exp.description}-${exp.amountMinor}`,
        kind: 'EXPENSE',
        groupId,
        createdBy: data.currentUserId,
        amountMinor: exp.amountMinor,
        currency: exp.currency,
        exchangeRateMicros: DEFAULT_EXCHANGE_RATE_MICROS,
        baseCurrency: 'USD',
        splitType: 'exact',
        payers: exp.payers.map((p) => ({
          participantId: mapId(p.participantId),
          paidMinor: p.paidMinor,
        })),
        splits: exp.splits.map((s) => ({
          participantId: mapId(s.participantId),
          shareMinor: s.shareMinor,
        })),
        description: exp.description,
        version: 1,
        createdAtMs,
      });
      imported += 1;
    }

    await refreshAll();
    return { imported, warnings: [...parsed.warnings] };
  };

  const handleAppendLedger = async (entry: LedgerEntry) => {
    await appendLocalLedgerEntry(entry);
    await refreshAll();
  };

  const handleQuickAddFriend = async (displayName: string): Promise<string> => {
    const created = await createLocalFriend({
      ownerUserId: data.currentUserId,
      displayName,
    });
    await refreshAll();
    return created.id;
  };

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
      await deleteAndAnonymizeRemoteAccount(data.currentUserId);
    }
    await deleteAndAnonymizeLocalData();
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
    if (currentRoute.name === 'captureOnboarding') {
      const latestConsent = data.consents.find((c) => c.consentType === 'notification_capture');
      return (
        <CaptureOnboardingScreen
          locale={data.locale}
          hasNotificationAccess={data.hasNotificationAccess}
          isBatteryExempt={data.isBatteryExempt}
          canDrawOverlays={data.canDrawOverlays}
          consentGranted={latestConsent?.granted ?? false}
          onSaveConsent={async (granted) => {
            await recordLocalConsent(data.currentUserId, 'notification_capture', granted);
            await refreshAll();
          }}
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
          onQueueParsedCapture={async (parsed) => {
            await upsertLocalSupplementalCapture(parsed);
            await refreshAll();
          }}
          onToggleAllowlistPkg={async (pkg, enabled) => {
            const next = new Set(data.allowlist);
            if (enabled) next.add(pkg);
            else next.delete(pkg);
            const arr = Array.from(next);
            await setLocalAllowlist(arr);
            divitapCapture.setAllowlist(arr);
            await refreshAll();
          }}
          onClearDebugLogs={async () => {
            divitapCapture.clearDebugLogs();
            await refreshAll();
          }}
          onRefreshCaptures={refreshAll}
          onOpenSystemSettings={() => divitapCapture.openNotificationAccessSettings()}
          onBack={goBack}
        />
      );
    }
    if (currentRoute.name === 'insights') {
      return <InsightsScreen data={data} onBack={goBack} />;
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
          onSaveSettlement={handleAppendLedger}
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
            onDisableDigestMode={async () => {
              await setLocalDigestSettings({ enabled: false, hour: data.digestSettings.hour });
              divitapCapture.setDigestModeEnabled(false);
              await refreshAll();
            }}
            onCapturePersonal={(c) => void handleCapturePersonal(c)}
            onCapturePerson={handleCapturePerson}
            onCaptureShare={handleCaptureShare}
            onCaptureIgnore={handleCaptureIgnore}
            onSaveCaptureExpense={(entry, captureId) => handleSaveExpense(entry, captureId)}
            onNavigate={navigate}
            onSyncNow={() => void handleSyncNow()}
          />
        );
      case 'groups':
        return (
          <GroupsScreen
            data={data}
            joinCode={joinCode}
            onJoined={async () => {
              setJoinCode(null);
              await refreshAll();
            }}
            selectedGroupId={selectedGroupId}
            onSelectGroup={setSelectedGroupId}
            onQuickAddExpense={(entry) => handleSaveExpense(entry)}
            onCreateGroup={async (name, extraMemberNames, groupMode, tripCurrency) => {
              await createLocalGroup({
                name,
                createdBy: data.currentUserId,
                ownerDisplayName: data.currentUserName,
                extraMemberNames,
                groupMode,
                tripCurrency,
              });
              await refreshAll();
            }}
            onUpdateGroupMode={async (groupId, groupMode, tripCurrency) => {
              await updateLocalGroupMode(groupId, groupMode, tripCurrency);
              await refreshAll();
            }}
            onAddMember={async (groupId, displayName) => {
              await addLocalGroupMember(groupId, displayName);
              await refreshAll();
            }}
            onRemoveMember={async (memberId) => {
              await removeLocalGroupMember(memberId);
              await refreshAll();
            }}
            onArchiveGroup={async (groupId) => {
              await archiveLocalGroup(groupId);
              await refreshAll();
            }}
            onCreateBalanceLink={async (params) => {
              const created = await createLocalBalanceLink(params);
              if (data.authEmail) {
                await publishRemoteBalanceLink({
                  id: created.id,
                  shareToken: created.shareToken,
                  ownerUserId: data.currentUserId,
                  groupId: created.groupId,
                  title: created.title,
                  currency: created.currency,
                  summary: [...params.summary],
                }).catch(() => false);
              }
              await refreshAll();
            }}
            onRevokeBalanceLink={async (id) => {
              await revokeLocalBalanceLink(id);
              await refreshAll();
            }}
            onToggleRecurringRule={async (id, active) => {
              await toggleLocalRecurringRule(id, active);
              await refreshAll();
            }}
            onRunDueRecurring={async () => {
              const count = await runDueRecurringRules(Date.now());
              await refreshAll();
              return count;
            }}
            onImportSplitwiseCsv={handleImportSplitwiseCsv}
            onNavigate={navigate}
          />
        );
      case 'friends':
        return (
          <FriendsScreen
            data={data}
            selectedFriendId={selectedFriendId}
            onSelectFriend={setSelectedFriendId}
            onAddFriend={async (displayName, placeholderEmail) => {
              await createLocalFriend({
                ownerUserId: data.currentUserId,
                displayName,
                placeholderEmail,
              });
              await refreshAll();
            }}
            onRemoveFriend={async (friendId) => {
              await removeLocalFriend(friendId);
              await refreshAll();
            }}
            onClaimFriend={async (friendId, email) => {
              await claimLocalFriend(friendId, email);
              await refreshAll();
            }}
            onNavigate={navigate}
          />
        );
      case 'personal':
        return (
          <PersonalSpacesScreen
            data={data}
            onAddPersonalEntry={async (entry: PersonalEntryRecord) => {
              await appendLocalPersonalEntry(entry);
              await refreshAll();
            }}
            onCreateSpace={async (name, currency) => {
              await createLocalPersonalSpace(data.currentUserId, name, currency);
              await refreshAll();
            }}
            onUpdateReimbursement={async (entryId, status) => {
              await updatePersonalReimbursementStatus(entryId, status);
              await refreshAll();
            }}
            onSaveBudget={async (budget: Omit<BudgetRule, 'id'> & { id?: string }) => {
              await upsertLocalBudget(budget);
              await refreshAll();
            }}
            onLearnMerchantRule={async (merchant, category) => {
              await learnLocalMerchantRule({
                merchant,
                category,
                defaultDecision: 'PERSONAL',
              });
              await refreshAll();
            }}
            onOpenInsights={() => navigate({ name: 'insights' })}
          />
        );
      case 'settings':
        return (
          <SettingsScreen
            data={data}
            signedOutNotice={signedOutNotice && !data.authEmail}
            onRetryFailed={async (id) => {
              await retryOutboxItem(id);
              await handleSyncNow();
            }}
            onResolveConflict={async (item, choice) => {
              if (choice === 'mine') await keepMineForConflict(item);
              else await dropOutboxItem(item.id);
              await refreshAll();
            }}
            onToggleAllowlistPkg={async (pkg, enabled) => {
              const next = new Set(data.allowlist);
              if (enabled) next.add(pkg);
              else next.delete(pkg);
              const arr = Array.from(next);
              await setLocalAllowlist(arr);
              divitapCapture.setAllowlist(arr);
              await refreshAll();
            }}
            onToggleTestPkg={handleToggleTestPkg}
            onSyncNow={handleSyncNow}
            onExportData={exportAllLocalData}
            onDeleteAccount={handleDeleteAccount}
            onChangeLocale={changeLocale}
            onChangeHomeCurrency={async (cur) => {
              await setLocalHomeCurrency(cur);
              divitapCapture.setFallbackCurrency(cur);
              await refreshAll();
            }}
            onToggleDigestMode={async (enabled) => {
              await setLocalDigestSettings({ enabled, hour: data.digestSettings.hour });
              divitapCapture.setDigestModeEnabled(enabled);
              await refreshAll();
            }}
            onNavigate={navigate}
          />
        );
    }
  };

  const popupCapture = activePopupCaptureId
    ? data.captures.find(
        (c) => c.id === activePopupCaptureId && c.decision === 'UNREVIEWED'
      ) ?? null
    : null;

  const dismissPopup = () => {
    if (activePopupCaptureId) {
      dismissedPopupIdsRef.current.add(activePopupCaptureId);
    }
    setActivePopupCaptureId(null);
  };

  const quickRouteCapture = async (
    capture: CaptureRecord,
    target: { kind: 'group' | 'friend'; id: string; participantIds: string[] }
  ) => {
    await applyCaptureDecisionEverywhere(capture.id, 'SHARED');
    if (capture.amountMinor > 0 && target.participantIds.length >= 2) {
      await appendLocalLedgerEntry({
        id: createUuidV4(),
        idempotencyKey: `popup-route-${capture.id}`,
        kind: 'EXPENSE',
        groupId: target.kind === 'group' ? target.id : null,
        friendLinkId: target.kind === 'friend' ? target.id : null,
        createdBy: data.currentUserId,
        amountMinor: capture.amountMinor,
        currency: capture.currency,
        exchangeRateMicros: DEFAULT_EXCHANGE_RATE_MICROS,
        baseCurrency: data.homeCurrency,
        splitType: 'equal',
        payers: [{ participantId: data.currentUserId, paidMinor: capture.amountMinor }],
        splits: splitEqual(capture.amountMinor, target.participantIds),
        description: capture.merchant === 'Needs details' ? 'Captured Expense' : capture.merchant,
        version: 1,
        createdAtMs: Date.now(),
      });
      await learnLocalMerchantRule({
        merchant: capture.merchant,
        category: 'Shared',
        defaultDecision: 'SHARED',
        targetGroupId: target.kind === 'group' ? target.id : null,
      });
    }
    dismissPopup();
    await refreshAll();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.body}>{renderContent()}</View>
      {bootReady && currentRoute.name === 'tabs' ? (
        <BottomNav activeTab={currentRoute.tab} locale={data.locale} onSelectTab={selectTab} />
      ) : null}
      <BottomSheet
        visible={popupCapture !== null}
        title={t(data.locale, 'quickPopupTitle')}
        onClose={dismissPopup}
        testID="quick-capture-popup-modal"
      >
        {popupCapture ? (
          <View style={styles.popupBody}>
            <View style={styles.popupSummary}>
              <Text style={[styles.popupMerchant, { color: colors.text }]}>
                {popupCapture.merchant}
              </Text>
              <Amount
                amountMinor={popupCapture.amountMinor}
                currency={popupCapture.currency}
                direction="neutral"
              />
            </View>
            <Button
              label={t(data.locale, 'personalBtn')}
              variant="secondary"
              testID="popup-route-personal"
              onPress={() => {
                dismissPopup();
                void handleCapturePersonal(popupCapture);
              }}
            />
            {data.groups
              .filter((g) => !g.archivedAt)
              .map((g, idx) => {
                const pids = Array.from(
                  new Set([
                    data.currentUserId,
                    ...data.groupMembers
                      .filter((m) => m.groupId === g.id)
                      .map((m) => m.userId ?? m.id),
                  ])
                );
                return (
                  <Button
                    key={g.id}
                    label={`${t(data.locale, 'shareBtn')}: ${g.name}`}
                    variant="secondary"
                    testID={`popup-route-group-${idx}`}
                    onPress={() =>
                      void quickRouteCapture(popupCapture, {
                        kind: 'group',
                        id: g.id,
                        participantIds: pids,
                      })
                    }
                  />
                );
              })}
            {data.friends.map((f, idx) => (
              <Button
                key={f.id}
                label={`${t(data.locale, 'personBtn')}: ${f.displayName}`}
                variant="secondary"
                testID={`popup-route-friend-${idx}`}
                onPress={() =>
                  void quickRouteCapture(popupCapture, {
                    kind: 'friend',
                    id: f.id,
                    participantIds: [data.currentUserId, f.id],
                  })
                }
              />
            ))}
            <Button
              label={t(data.locale, 'quickPopupCustomBtn')}
              testID="popup-route-custom"
              onPress={() => {
                const cap = popupCapture;
                dismissPopup();
                handleCaptureShare(cap);
              }}
            />
            <Button
              label={t(data.locale, 'laterBtn')}
              variant="ghost"
              testID="popup-route-dismiss"
              onPress={dismissPopup}
            />
          </View>
        ) : null}
      </BottomSheet>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <BottomSheetHost />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <DiviTapAppShell />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? tokens.spacing.xl) : 0,
    paddingBottom: Platform.OS === 'android' ? tokens.spacing.lg : 0,
  },
  body: {
    flex: 1,
  },
  bootWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: tokens.spacing.lg,
  },
  popupBody: {
    gap: tokens.spacing.sm,
  },
  popupSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: tokens.spacing.xs,
  },
  popupMerchant: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    flex: 1,
    marginRight: tokens.spacing.sm,
  },
});
