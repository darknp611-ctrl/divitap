import * as Network from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { entryForView, resolveCurrentIdentity, resolveIdFields, resolveClaimedMembers, resolveLedgerEntry, settlementNews } from '@divitap/core';
import { localeFromDevice, t } from '../i18n';
import {
  listLocalPersonalRecurring,
  runDuePersonalRecurring,
  listRoutedCaptureIds,
  listPendingPayments,
  getFirstLaunchGuideDone,
  getLocalAllowlist,
  getLocalDigestSettings,
  getLocalHomeCurrency,
  getLocalIdentity,
  getLocalLocale,
  getOrCreateDefaultPersonalSpace,
  linkLocalIdentity,
  getAppSetting,
  isPersonalSyncOn,
  setAppSetting,
  listAllOutbox,
  pruneSyncedOutbox,
  listLocalBalanceLinks,
  listLocalBudgets,
  listLocalConsents,
  listFriendLinks,
  listLocalFriends,
  listFormerLocalGroupMembers,
  listBoxPersonal,
  listLocalGroupMembers,
  listLocalGroups,
  listLocalLedgerEntries,
  listLocalMerchantRules,
  listLocalPersonalEntries,
  listLocalPersonalSpaces,
  listLocalRecurringRules,
  listLocalSupplementalCaptures,
  runDueRecurringRules,
} from '../data/localDb';
import {
  flushOutboxToSupabase,
  watchSharedEntries,
  pullFromSupabase,
  getCurrentSession,
  accountDisplayName,
  subscribeUnexpectedSignOut,
} from '../data/supabaseClient';
import { getAccountLogin, getMyProfile, getSharedPictures, NO_PROFILE, pullProfiles } from '../data/account';
import { claimPremium } from '../data/playBilling';
import { refreshServerTier } from '../data/serverTier';
import { getGroupPhotos, pullGroupPhotos } from '../data/groupPhotos';
import { createSyncRunner } from '../data/syncRunner';
import { applyPendingCaptureRoutes, syncNativeCaptureSettings } from '../data/captureRoutes';
import { reportError } from '../observability';
import { divitapCapture } from '../native/divitapCapture';
import { plainMoney } from '../utils/money';
import { friendsForView } from '../utils/linkedFriends';
import type { AppDataSnapshot, LastSync } from '../types/navigation';
import { INITIAL_SNAPSHOT, LOCAL_USER_NAME } from './snapshot';
import type { Navigation } from './useNavigationStack';

/** Everything the screens read, kept in step with the phone's database and, when signed in, the server. */
export function useAppData({ currentRoute, selectedGroupId, selectedFriendId, setRouteStack }: Navigation) {
  const [data, setData] = useState<AppDataSnapshot>(INITIAL_SNAPSHOT);
  const dataRef = useRef(data);
  dataRef.current = data;
  // The session ended without the user signing out (expired or revoked): Settings says so (Design 4).
  const [signedOutNotice, setSignedOutNotice] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const seenCaptureIdsRef = useRef<Set<string> | null>(null);
  const initialLaunchResolvedRef = useRef(false);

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
      const boxPersonalIds = await listBoxPersonal();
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
        boxPersonalIds,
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
          t(localeFromDevice(Intl.DateTimeFormat().resolvedOptions().locale), 'openFailTitle'),
          t(localeFromDevice(Intl.DateTimeFormat().resolvedOptions().locale), 'openFailBody')
        );
      }
    } finally {
      setBootReady(true);
    }
    // Every refresh (local write, foreground) asks for a sync; the runner keeps one in flight (Design 5).
    if (!opts?.fromSync) void syncRunnerRef.current?.request();
  }, [setRouteStack]);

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
          await refreshServerTier()
            .then(claimPremium)
            .catch((err: unknown) => reportError(err, 'refresh-tier'));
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

  /** "Sync now" skips the backoff wait but still shares a run already in flight. */
  const handleSyncNow = () => syncRunnerRef.current?.request(true) ?? Promise.resolve();

  return { data, dataRef, bootReady, signedOutNotice, refreshAll, syncRunnerRef, handleSyncNow };
}

export type AppData = ReturnType<typeof useAppData>;
