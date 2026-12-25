import { StyleSheet, View } from 'react-native';
import { personalRuleFor } from '@divitap/core';
import { DesignPlayground, SkeletonLoader, tokens, useTheme } from '@divitap/ui';
import {
  addLocalGroupMember,
  appendLocalPersonalEntry,
  archiveLocalGroup,
  deleteLocalPersonalSpace,
  unarchiveLocalGroup,
  updateLocalPersonalEntry,
  upsertLocalBudget,
  deleteLocalBudget,
  claimLocalFriend,
  removeLocalFriend,
  createLocalFriend,
  createLocalGroup,
  createLocalPersonalSpace,
  addPendingPayment,
  routePendingPayment,
  routeLocalCapture,
  exportAllLocalData,
  dropOutboxItem,
  retryOutboxItem,
  recordLocalConsent,
  removeLocalGroupMember,
  runDueRecurringRules,
  setLocalAllowlist,
  setFirstLaunchGuideDone,
  setLocalDigestSettings,
  setLocalHomeCurrency,
  toggleLocalRecurringRule,
  updateLocalGroupMode,
  upsertLocalSupplementalCapture,
  type PersonalEntryRecord,
  importLocally,
} from '../data/localDb';
import { setPersonalSync, keepMineForConflict, publishRemoteBalanceLink, refreshRemoteBalanceLink } from '../data/supabaseClient';
import { saveProfile } from '../data/account';
import { openBalanceLink } from '../data/balanceLink';
import { saveGroupDetails } from '../data/groupPhotos';
import { ImportScreen } from '../screens/ImportScreen';
import { SetPasswordScreen } from '../screens/SetPasswordScreen';
import { divitapCapture } from '../native/divitapCapture';
import { AddExpenseScreen } from '../screens/AddExpenseScreen';
import { AuthScreen } from '../screens/AuthScreen';
import { PaywallScreen } from '../screens/PaywallScreen';
import { ReceiptScanScreen } from '../screens/ReceiptScanScreen';
import { CaptureHealthScreen } from '../screens/CaptureHealthScreen';
import { CaptureOnboardingScreen } from '../screens/CaptureOnboardingScreen';
import { ExpenseDetailScreen } from '../screens/ExpenseDetailScreen';
import { FriendsScreen } from '../screens/FriendsScreen';
import { GroupsScreen } from '../screens/GroupsScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { InsightsScreen } from '../screens/InsightsScreen';
import { OnboardingGuideScreen } from '../screens/OnboardingGuideScreen';
import { PersonalSpacesScreen } from '../screens/PersonalSpacesScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { SettleUpScreen } from '../screens/SettleUpScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import type { MainTab } from '../types/navigation';
import type { AppActions } from './useAppActions';
import type { AppData } from './useAppData';
import type { Navigation } from './useNavigationStack';

/** Draws the open screen and connects it to the app's data and actions. */
export function AppRoutes(props: Navigation & AppData & AppActions) {
  const { mode, setMode } = useTheme();
  const {
    entitlements,
    lockedOut,
    navigate,
    splitCard,
    guard,
    afterSave,
    flyCapture,
    changeLocale,
    handleAppendLedger,
    handleCaptureDelete,
    handleCaptureDeleteOne,
    handleCaptureIgnore,
    handleCapturePerson,
    handleCapturePersonal,
    handleCaptureRestore,
    handleCaptureShare,
    handleCreateRecurringRule,
    handleDeleteAccount,
    handleQuickAddFriend,
    handleSaveExpense,
    handleSettle,
    handleToggleTestPkg,
    handleSyncNow,
    bootReady,
    data,
    signedOutNotice,
    refreshAll,
    routeStack,
    setRouteStack,
    currentRoute,
    selectedGroupId,
    setSelectedGroupId,
    selectedFriendId,
    setSelectedFriendId,
    joinCode,
    setJoinCode,
    goBack,
  } = props;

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
        onOpenSystemSettings={() => divitapCapture.openNotificationAccessSettings()}
        onBack={goBack}
      />
    );
  }
  if (currentRoute.name === 'receiptScan') {
    return (
      <ReceiptScanScreen
        data={data}
        onQueueParsedCapture={guard('onQueueParsedCapture', async (parsed) => {
          await upsertLocalSupplementalCapture(parsed);
          await refreshAll();
        })}
        onRefreshCaptures={refreshAll}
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
          mayFile={() => !lockedOut('manualEntries')}
          scanLocked={!entitlements.hasFeature('receiptScan')}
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
            // A payment typed on this page has an id that no capture has; a captured one was counted when it was filed.
            if (!data.captures.some((c) => c.id === captureId) && lockedOut('manualEntries')) return;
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
            if (lockedOut('manualEntries')) return;
            await addPendingPayment(payment);
            await refreshAll();
          })}
          onRoutePending={guard('onRoutePending', async (pendingId, spaceId, entry) => {
            await routePendingPayment(pendingId, spaceId, entry);
            await refreshAll();
          })}
          onOpenInsights={(spaceId) => navigate({ name: 'insights', spaceId })}
          chartsLocked={!entitlements.hasFeature('chartView')}
          onUpgrade={() => navigate({ name: 'paywall', reason: 'chartView' })}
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
}

const styles = StyleSheet.create({
  bootWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: tokens.spacing.lg,
  },
});
