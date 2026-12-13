import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Plus,
  Users,
  X,
} from 'lucide-react-native';
import {
  buildDigestSummary,
  computeConvertedNetBalances,
  resolveEffectiveExpenses,
  splitEqual,
  suggestForMerchant,
  type CaptureRecord,
  type LedgerEntry,
} from '@divitap/core';
import {
  Amount,
  Banner,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  FloatingActionButton,
  GradientSurface,
  SkeletonLoader,
  Toggle,
  tokens,
  useTheme,
  Logo,
} from '@divitap/ui';
import { t } from '../i18n';
import { createUuidV4 } from '../utils/formatting';
import type { AppDataSnapshot, Route } from '../types/navigation';

export interface HomeScreenProps {
  data: AppDataSnapshot;
  focusedCaptureId?: string;
  onRefresh: () => void;
  onToggleTestPkg: (enabled: boolean) => void;
  onDisableDigestMode: () => Promise<void>;
  onCapturePersonal: (capture: CaptureRecord) => void;
  onCapturePerson: (capture: CaptureRecord) => void;
  onCaptureShare: (capture: CaptureRecord) => void;
  onCaptureIgnore: (captureId: string) => void;
  /** One-tap split from the Route & Split sheet: saves the expense and marks the capture shared. */
  onSaveCaptureExpense: (entry: LedgerEntry, captureId: string) => Promise<void>;
  onNavigate: (route: Route) => void;
  onSyncNow: () => void;
}

function buildSampleCaptures(currency: string): CaptureRecord[] {
  const now = Date.now();
  return [
    {
      id: 'sample-cap-1',
      fingerprint: 'sample-1',
      sourcePackage: 'com.samsung.android.spay',
      amountMinor: 1840,
      currency,
      merchant: 'Blue Bottle Coffee',
      cardLast4: '4821',
      status: 'POSTED',
      decision: 'UNREVIEWED',
      linkedCaptureId: null,
      confidence: 0.96,
      createdAtMs: now - 180_000,
      updatedAtMs: now - 180_000,
    },
    {
      id: 'sample-cap-2',
      fingerprint: 'sample-2',
      sourcePackage: 'com.google.android.apps.walletnfcrel',
      amountMinor: 6420,
      currency,
      merchant: 'Trader Joes',
      cardLast4: '4821',
      status: 'PENDING',
      decision: 'UNREVIEWED',
      linkedCaptureId: null,
      needsDetails: true,
      confidence: 0.72,
      createdAtMs: now - 3_600_000,
      updatedAtMs: now - 3_600_000,
    },
  ];
}

function buildSampleLedgerEntries(userId: string, currency: string): LedgerEntry[] {
  const now = Date.now();
  return [
    {
      id: 'sample-exp-1',
      idempotencyKey: 'sample-exp-1',
      kind: 'EXPENSE',
      groupId: 'sample-grp-1',
      friendLinkId: null,
      createdBy: userId,
      amountMinor: 9600,
      currency,
      exchangeRateMicros: 1_000_000,
      splitType: 'equal',
      payers: [{ participantId: userId, paidMinor: 9600 }],
      splits: [
        { participantId: userId, shareMinor: 4800 },
        { participantId: 'sample-friend-1', shareMinor: 4800 },
      ],
      description: 'Groceries & Dinner',
      version: 1,
      createdAtMs: now - 7_200_000,
    },
    {
      id: 'sample-exp-2',
      idempotencyKey: 'sample-exp-2',
      kind: 'EXPENSE',
      groupId: null,
      friendLinkId: 'sample-friend-2',
      createdBy: 'sample-friend-2',
      amountMinor: 3200,
      currency,
      exchangeRateMicros: 1_000_000,
      splitType: 'equal',
      payers: [{ participantId: 'sample-friend-2', paidMinor: 3200 }],
      splits: [
        { participantId: userId, shareMinor: 1600 },
        { participantId: 'sample-friend-2', shareMinor: 1600 },
      ],
      description: 'Cinema Tickets',
      version: 1,
      createdAtMs: now - 86_400_000,
    },
  ];
}

function Initials({ label, size = 40 }: { label: string; size?: number }) {
  const { colors } = useTheme();
  const letters = label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || '?';
  return (
    <View
      style={[
        styles.initials,
        { width: size, height: size, borderRadius: size / 2, borderColor: colors.primaryFill },
      ]}
    >
      <Text style={[styles.initialsText, { color: colors.primaryFill }]}>{letters}</Text>
    </View>
  );
}

export function HomeScreen({
  data,
  focusedCaptureId,
  onRefresh,
  onToggleTestPkg,
  onDisableDigestMode,
  onCapturePersonal,
  onCaptureShare,
  onCaptureIgnore,
  onSaveCaptureExpense,
  onNavigate,
  onSyncNow,
}: HomeScreenProps) {
  const { colors } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const showDeveloperTools = __DEV__ || data.isDebugBuild;

  const [refreshing, setRefreshing] = useState(false);
  const [splitTargetCapture, setSplitTargetCapture] = useState<CaptureRecord | null>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [sampleMode, setSampleMode] = useState(false);
  const [simulateLoading, setSimulateLoading] = useState(false);
  const [simulateError, setSimulateError] = useState(false);
  const [simulateOffline, setSimulateOffline] = useState(false);

  const activeLedger = useMemo(
    () =>
      sampleMode
        ? buildSampleLedgerEntries(data.currentUserId, data.homeCurrency)
        : data.ledgerEntries,
    [sampleMode, data.ledgerEntries, data.currentUserId, data.homeCurrency]
  );

  const activeCaptures = useMemo(() => {
    const source = sampleMode
      ? buildSampleCaptures(data.homeCurrency)
      : data.captures;
    // Only captures still waiting for a decision belong in the Item box.
    return source
      .filter((c) => c.decision === 'UNREVIEWED')
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [sampleMode, data.captures, data.homeCurrency]);

  const unreviewedCount = useMemo(
    () => activeCaptures.filter((c) => c.decision === 'UNREVIEWED').length,
    [activeCaptures]
  );

  const { netHome, owedToYouMinor, youOweMinor } = useMemo(() => {
    const scopeBuckets = new Map<string, LedgerEntry[]>();
    for (const entry of activeLedger) {
      const scopeKey = entry.groupId
        ? `g:${entry.groupId}`
        : entry.friendLinkId
        ? `f:${entry.friendLinkId}`
        : 'direct';
      const arr = scopeBuckets.get(scopeKey);
      if (arr) arr.push(entry);
      else scopeBuckets.set(scopeKey, [entry]);
    }
    let owed = 0;
    let owe = 0;
    for (const bucket of scopeBuckets.values()) {
      const scopeNet =
        computeConvertedNetBalances(bucket, data.homeCurrency)[data.currentUserId] ?? 0;
      if (scopeNet > 0) owed += scopeNet;
      else if (scopeNet < 0) owe += Math.abs(scopeNet);
    }
    const net =
      computeConvertedNetBalances(activeLedger, data.homeCurrency)[data.currentUserId] ?? 0;
    return { netHome: net, owedToYouMinor: owed, youOweMinor: owe };
  }, [activeLedger, data.homeCurrency, data.currentUserId]);

  const netDirection = netHome > 0 ? 'owed' : netHome < 0 ? 'owe' : 'neutral';
  const netLabel =
    netHome > 0
      ? t(data.locale, 'homeYouAreOwedLabel')
      : netHome < 0
      ? t(data.locale, 'homeYouOweLabel')
      : t(data.locale, 'homeAllSettledLabel');

  const recentExpenses = useMemo(
    () =>
      resolveEffectiveExpenses(activeLedger)
        .filter((r) => !r.isDeleted)
        .slice(-5)
        .reverse(),
    [activeLedger]
  );

  const digest = useMemo(
    () => buildDigestSummary(activeCaptures, Date.now(), 24),
    [activeCaptures]
  );

  const handlePullRefresh = () => {
    setRefreshing(true);
    Promise.resolve(onRefresh()).finally(() => setRefreshing(false));
  };

  const captureCardWidth =
    activeCaptures.length > 1
      ? Math.max(260, Math.min(340, screenWidth - tokens.spacing.xxl))
      : Math.max(260, screenWidth - tokens.spacing.md * 2);

  return (
    <View style={[styles.screenBg, { backgroundColor: colors.background }]}>
    <ScrollView
      style={styles.screenBg}
      contentContainerStyle={styles.container}
      testID="divitap-home-screen"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handlePullRefresh}
          tintColor={colors.primary}
        />
      }
    >
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <GradientSurface
            colors={[colors.heroStart, colors.heroMid, colors.heroEnd]}
            style={[styles.logoTile, { shadowColor: colors.primaryFill }]}
          >
            <Logo size={40} markOnly />
          </GradientSurface>
          <View
            style={[styles.logoDot, { backgroundColor: colors.badge, borderColor: colors.background }]}
          />
          <View>
            <Text style={[styles.welcome, { color: colors.primary }]}>
              {t(data.locale, 'homeWelcomeBack')}
            </Text>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1} testID="divitap-app-title">
              {data.authEmail ? data.currentUserName : t(data.locale, 'appName')}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            data.hasNotificationAccess
              ? t(data.locale, 'homeCaptureActiveBadge')
              : t(data.locale, 'homeCaptureOffBadge')
          }
          onPress={() => onNavigate({ name: 'captureOnboarding' })}
          testID="notification-access-status"
          style={({ pressed }) => [
            styles.statusPill,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: data.hasNotificationAccess ? colors.primaryFill : colors.textMuted },
            ]}
          />
          <Text style={[styles.statusPillText, { color: colors.text }]} numberOfLines={1}>
            {data.hasNotificationAccess
              ? t(data.locale, 'homeCaptureActiveBadge')
              : t(data.locale, 'homeCaptureOffBadge')}
          </Text>
        </Pressable>
      </View>

      {simulateOffline ? (
        <Banner
          tone="warning"
          title={t(data.locale, 'homeOfflineBannerTitle')}
          message={t(data.locale, 'homeOfflineBannerBody')}
          testID="home-offline-banner"
        />
      ) : null}

      {simulateError ? (
        <Banner
          tone="error"
          title={t(data.locale, 'homeErrorBannerTitle')}
          action={
            <Button
              label={t(data.locale, 'homeErrorBannerRetry')}
              variant="secondary"
              onPress={() => {
                setSimulateError(false);
                onRefresh();
              }}
            />
          }
          testID="home-error-banner"
        />
      ) : null}

      {simulateLoading ? (
        <Card testID="home-loading-card">
          <SkeletonLoader lines={4} height={22} />
        </Card>
      ) : (
        <>
          <GradientSurface
            colors={[colors.heroStart, colors.heroMid, colors.heroEnd]}
            style={[styles.heroCard, { borderColor: colors.border }]}
            testID="balance-summary-card"
          >
            <View style={styles.heroTopRow}>
              <Text style={[styles.heroLabel, { color: colors.onHero }]}>
                {t(data.locale, 'homeBalanceOverallLabel')}
              </Text>
              <View style={[styles.heroChip, { borderColor: colors.onHero }]}>
                <View style={[styles.frost, { backgroundColor: colors.onTile }]} />
                <Text style={[styles.heroChipText, { color: colors.onHero }]}>{data.homeCurrency}</Text>
              </View>
            </View>
            <Amount
              amountMinor={netHome}
              currency={data.homeCurrency}
              direction={netDirection}
              label=""
              size="display"
              align="start"
              color={colors.onHero}
              smallCurrency
              testID="home-net-balance-amount"
            />
            <View style={[styles.heroChip, styles.heroStatus, { borderColor: colors.onHero }]}>
              <View style={[styles.frost, { backgroundColor: colors.onTile }]} />
              <Text style={[styles.heroChipText, { color: colors.onHero }]}>
                {netHome === 0 ? `✓ ${t(data.locale, 'homeAllSettledLabel')}` : `✓ ${netLabel}`}
              </Text>
            </View>

            <View style={styles.splitSummaryRow}>
              <GradientSurface colors={[colors.owedStart, colors.owedEnd]} style={styles.tile}>
                <View style={styles.splitLabelRow}>
                  <View style={[styles.splitDot, { backgroundColor: colors.onTile }]} />
                  <Text style={[styles.tileLabel, { color: colors.onTile }]}>
                    {t(data.locale, 'homeYouAreOwedLabel')}
                  </Text>
                </View>
                <Amount
                  amountMinor={owedToYouMinor}
                  currency={data.homeCurrency}
                  direction="neutral"
                  label=""
                  size="subtitle"
                  align="start"
                  color={colors.onTile}
                  smallCurrency
                  testID="home-owed-to-you-amount"
                />
              </GradientSurface>
              <GradientSurface colors={[colors.oweStart, colors.oweEnd]} style={styles.tile}>
                <View style={styles.splitLabelRow}>
                  <View style={[styles.splitDot, { backgroundColor: colors.onTile }]} />
                  <Text style={[styles.tileLabel, { color: colors.onTile }]}>
                    {t(data.locale, 'homeYouOweLabel')}
                  </Text>
                </View>
                <Amount
                  amountMinor={youOweMinor}
                  currency={data.homeCurrency}
                  direction="neutral"
                  label=""
                  size="subtitle"
                  align="start"
                  color={colors.onTile}
                  smallCurrency
                  testID="home-you-owe-amount"
                />
              </GradientSurface>
            </View>

            {data.pendingOutboxCount > 0 ? (
              <View style={styles.syncRow}>
                <Button
                  label={`${t(data.locale, 'homeSyncPendingBtn')} (${data.pendingOutboxCount})`}
                  variant="ghost"
                  testID="home-sync-now-btn"
                  onPress={onSyncNow}
                />
              </View>
            ) : null}
          </GradientSurface>

          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                {t(data.locale, 'pendingInboxTitle')}
              </Text>
              {unreviewedCount > 0 ? (
                <View
                  style={[
                    styles.countBadge,
                    { backgroundColor: colors.warningSoft, borderColor: colors.warning },
                  ]}
                  testID="home-itembox-count-badge"
                >
                  <Text style={[styles.countBadgeText, { color: colors.warning }]}>
                    {`${unreviewedCount} ${
                      unreviewedCount === 1
                        ? t(data.locale, 'homeWaitingSingular')
                        : t(data.locale, 'homeWaitingPlural')
                    }`}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.caption, { color: colors.textMuted }]}>
              {t(data.locale, 'confirmBeforeShareNote')}
            </Text>
          </View>

          {data.digestSettings.enabled ? (
            <Card testID="home-digest-card">
              <Text style={[styles.merchant, { color: colors.text }]}>
                {t(data.locale, 'digestModeTitle')}
              </Text>
              <Text
                style={[styles.caption, { color: colors.textMuted }]}
                testID="home-digest-summary-text"
              >
                {`${digest.captureCount} quiet capture(s) in last 24h${
                  digest.merchants.length > 0 ? ` • ${digest.merchants.slice(0, 3).join(', ')}` : ''
                }`}
              </Text>
              <View style={styles.syncRow}>
                <Button
                  label={t(data.locale, 'instantModeWarningBtn')}
                  variant="secondary"
                  testID="home-switch-instant-btn"
                  onPress={() => void onDisableDigestMode()}
                />
              </View>
            </Card>
          ) : null}

          <View testID="pending-inbox-list">
            {activeCaptures.length === 0 ? (
              <Card style={styles.dashedCard}>
                <EmptyState
                  title={t(data.locale, 'captureInboxEmptyTitle')}
                  description={t(data.locale, 'captureInboxEmptyDesc')}
                  action={
                    !data.hasNotificationAccess ? (
                      <Button
                        label={t(data.locale, 'authCapturePromptCta')}
                        variant="primary"
                        testID="open-access-settings-btn"
                        onPress={() => onNavigate({ name: 'captureOnboarding' })}
                      />
                    ) : undefined
                  }
                  testID="empty-inbox-text"
                />
              </Card>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.carousel}
              >
                {activeCaptures.map((item, idx) => {
                  const suggestion = suggestForMerchant(item.merchant, data.merchantRules);
                  const isFocused = focusedCaptureId === item.id;
                  return (
                    <View
                      key={item.id}
                      testID={`capture-card-${idx}`}
                      style={[
                        styles.captureCard,
                        {
                          width: captureCardWidth,
                          backgroundColor: colors.surface,
                          borderColor: isFocused ? colors.primary : colors.warning,
                        },
                      ]}
                    >
                      <View style={styles.cardTop}>
                        <Initials label={item.merchant} />
                        <View style={styles.captureHeadCopy}>
                          <View style={styles.merchantRow}>
                            <Text
                              style={[styles.merchant, styles.shrink, { color: colors.text }]}
                              numberOfLines={1}
                              testID={`capture-merchant-${idx}`}
                            >
                              {item.merchant}
                            </Text>
                            <Text style={[styles.counter, { color: colors.textMuted }]}>
                              {idx + 1}/{activeCaptures.length}
                            </Text>
                          </View>
                          <Text
                            style={[styles.statusText, { color: colors.warning }]}
                            numberOfLines={2}
                            testID={`capture-decision-${idx}`}
                          >
                            {item.needsDetails ? `${t(data.locale, 'needsDetailsBadge')} • ` : ''}
                            Status: {item.status} | Decision: {item.decision}
                          </Text>
                        </View>
                        <Amount
                          amountMinor={item.amountMinor}
                          currency={item.currency}
                          direction="neutral"
                          size="body"
                          align="end"
                          smallCurrency
                          testID={`capture-amount-${idx}`}
                        />
                      </View>

                      <View style={[styles.suggestionPill, { borderColor: colors.warning, backgroundColor: colors.warningSoft }]}>
                        <Text
                          style={[styles.suggestionText, { color: colors.warning }]}
                          numberOfLines={1}
                          testID={suggestion ? `capture-suggestion-${idx}` : undefined}
                        >
                          {suggestion
                            ? `${t(data.locale, 'suggestedLabel')}: ${suggestion.suggestedDecision} • ${suggestion.suggestedCategory}`
                            : 'Tap Split or Personal'}
                        </Text>
                      </View>

                      <View style={styles.actionsRow}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={sampleMode}
                          onPress={() => onCapturePersonal(item)}
                          style={[styles.capBtn, { borderColor: colors.primaryFill }]}
                          testID={`action-personal-${idx}`}
                        >
                          <Text style={[styles.capBtnText, { color: colors.primaryFill }]}>{t(data.locale, 'personalBtn')}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          disabled={sampleMode}
                          onPress={() => setSplitTargetCapture(item)}
                          style={[styles.capBtn, { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill }]}
                          testID={`action-share-${idx}`}
                        >
                          <Text style={[styles.capBtnText, { color: colors.onPrimary }]}>{t(data.locale, 'homeSplitBtn')}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          disabled={sampleMode}
                          onPress={() => onCaptureIgnore(item.id)}
                          style={styles.capIgnore}
                          testID={`action-ignore-${idx}`}
                        >
                          <Text style={[styles.capBtnText, { color: colors.textMuted }]}>{t(data.locale, 'ignoreBtn')}</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>

          <View style={styles.activityHead}>
            <Text style={[styles.sectionTitle, styles.flex, { color: colors.text }]}>
              {t(data.locale, 'homeRecentActivityTitle')}
            </Text>
            {recentExpenses.length > 0 ? (
              <View style={[styles.roundBadge, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.roundBadgeText, { color: colors.primaryFill }]}>{recentExpenses.length}</Text>
              </View>
            ) : null}
          </View>

          {recentExpenses.length === 0 ? (
            <Card>
              <EmptyState
                title={t(data.locale, 'homeEmptyActivityTitle')}
                description={t(data.locale, 'homeEmptyActivityDesc')}
                testID="home-empty-activity"
              />
            </Card>
          ) : (
            <View style={styles.activityList} testID="home-activity-card">
              {recentExpenses.map((resolved, idx) => {
                const entry = resolved.effectiveEntry;
                const paidByMe = entry.payers
                  .filter((p) => p.participantId === data.currentUserId)
                  .reduce((acc, p) => acc + p.paidMinor, 0);
                const myShare = entry.splits
                  .filter((s) => s.participantId === data.currentUserId)
                  .reduce((acc, s) => acc + s.shareMinor, 0);
                const netEntry = paidByMe - myShare;
                const rowDirection = netEntry > 0 ? 'owed' : netEntry < 0 ? 'owe' : 'neutral';
                const rowColor = netEntry > 0 ? colors.positive : netEntry < 0 ? colors.negative : colors.textMuted;
                const rowLabel =
                  netEntry > 0
                    ? t(data.locale, 'homeYouLentLabel')
                    : netEntry < 0
                    ? t(data.locale, 'homeYouBorrowedLabel')
                    : t(data.locale, 'homeNotInvolvedLabel');
                const scope = entry.groupId
                  ? data.groups.find((g) => g.id === entry.groupId)?.name ?? 'Group'
                  : entry.friendLinkId
                  ? data.friends.find((f) => f.id === entry.friendLinkId)?.displayName ?? 'Friend'
                  : 'Direct';
                return (
                  <Pressable
                    key={resolved.rootId}
                    accessibilityRole="button"
                    disabled={sampleMode}
                    onPress={() => onNavigate({ name: 'expenseDetail', rootEntryId: resolved.rootId })}
                    style={[styles.activityRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    testID={`home-activity-item-${idx}`}
                  >
                    <Initials label={entry.description} />
                    <View style={styles.flex}>
                      <Text style={[styles.merchant, { color: colors.text }]} numberOfLines={1}>
                        {entry.description}
                      </Text>
                      <Text style={[styles.caption, { color: colors.textMuted }]} numberOfLines={1}>
                        {scope} • Split: {entry.splitType ?? 'equal'}
                        {resolved.isDisputed ? ' • Disputed' : ''}
                      </Text>
                    </View>
                    <View style={styles.activityRight}>
                      <Amount
                        amountMinor={Math.abs(netEntry !== 0 ? netEntry : entry.amountMinor)}
                        currency={entry.currency}
                        direction={rowDirection}
                        size="body"
                        align="end"
                        smallCurrency
                      />
                      <Text style={[styles.activityLabel, { color: rowColor }]}>{rowLabel}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      )}

      {showDeveloperTools ? (
        <Card style={styles.debugCard} testID="home-debug-card">
          <Pressable
            accessibilityRole="button"
            onPress={() => setDebugOpen((prev) => !prev)}
            testID="home-debug-toggle-header"
            style={styles.debugHeaderBtn}
          >
            <Text style={[styles.caption, { color: colors.textMuted }]}>
              {t(data.locale, 'homeDebugExpandLabel')}
            </Text>
            {debugOpen ? (
              <ChevronUp color={colors.textMuted} size={18} />
            ) : (
              <ChevronDown color={colors.textMuted} size={18} />
            )}
          </Pressable>
          {debugOpen ? (
            <View style={styles.debugBody}>
              <Toggle
                label={t(data.locale, 'homeDebugSampleToggle')}
                value={sampleMode}
                testID="home-debug-sample-toggle"
                onValueChange={setSampleMode}
              />
              <Toggle
                label={t(data.locale, 'homeDebugLoadingToggle')}
                value={simulateLoading}
                testID="home-debug-loading-toggle"
                onValueChange={setSimulateLoading}
              />
              <Toggle
                label={t(data.locale, 'homeDebugErrorToggle')}
                value={simulateError}
                testID="home-debug-error-toggle"
                onValueChange={setSimulateError}
              />
              <Toggle
                label={t(data.locale, 'authOfflinePreviewToggle')}
                value={simulateOffline}
                testID="home-debug-offline-toggle"
                onValueChange={setSimulateOffline}
              />
              <Toggle
                label={`Debug Shell Allowlist: ${data.testPkgAllowed ? 'ON' : 'OFF'}`}
                value={data.testPkgAllowed}
                testID="toggle-debug-allowlist-btn"
                onValueChange={onToggleTestPkg}
              />
              <View style={styles.ctaRow}>
                <Chip
                  label="Design Playground"
                  tone="secondary"
                  testID="open-playground-btn"
                  onPress={() => onNavigate({ name: 'playground' })}
                />
              </View>
            </View>
          ) : null}
        </Card>
      ) : null}

      <BottomSheet
        visible={splitTargetCapture !== null}
        title="Route & Split Expense"
        onClose={() => setSplitTargetCapture(null)}
        hideDone
        testID="home-split-choice-sheet"
      >
        {splitTargetCapture ? (() => {
          const cap = splitTargetCapture;
          const suggestion = suggestForMerchant(cap.merchant, data.merchantRules);
          // One-tap splits save at rate 1.0, so a foreign-currency capture goes to the full screen.
          const oneTap = cap.currency === data.homeCurrency && cap.merchant !== 'Needs details';
          const groups = data.groups.filter((g) => !g.archivedAt);
          const quickSplit = async (target: { groupId?: string; friendId?: string }) => {
            const ids = [data.currentUserId];
            if (target.groupId) {
              for (const m of data.groupMembers.filter((gm) => gm.groupId === target.groupId)) {
                const pid = m.userId ?? m.id;
                if (!ids.includes(pid)) ids.push(pid);
              }
            } else if (target.friendId) {
              ids.push(target.friendId);
            }
            setSplitTargetCapture(null);
            await onSaveCaptureExpense(
              {
                id: createUuidV4(),
                idempotencyKey: createUuidV4(),
                kind: 'EXPENSE',
                targetEntryId: null,
                groupId: target.groupId ?? null,
                friendLinkId: target.friendId ?? null,
                createdBy: data.currentUserId,
                amountMinor: cap.amountMinor,
                currency: cap.currency,
                exchangeRateMicros: 1_000_000,
                baseCurrency: data.homeCurrency,
                splitType: 'equal',
                payers: [{ participantId: data.currentUserId, paidMinor: cap.amountMinor }],
                splits: splitEqual(cap.amountMinor, ids),
                description: cap.merchant,
                category: suggestion?.suggestedCategory ?? 'General',
                version: 1,
                createdAtMs: Date.now(),
              },
              cap.id
            );
          };
          const Tile = ({ label, sub, onPress, testID }: { label: string; sub: string; onPress: () => void; testID: string }) => (
            <Pressable
              accessibilityRole="button"
              onPress={onPress}
              style={[styles.routeTile, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
              testID={testID}
            >
              <Initials label={label} size={32} />
              <View style={styles.flex}>
                <Text style={[styles.merchant, { color: colors.text }]} numberOfLines={1}>
                  {label}
                </Text>
                <Text style={[styles.caption, { color: colors.textMuted }]} numberOfLines={1}>
                  {sub}
                </Text>
              </View>
            </Pressable>
          );
          return (
            <View style={styles.routeBody}>
              <View style={styles.routeHead}>
                <Text style={[styles.caption, styles.flex, { color: colors.textMuted }]}>
                  One-tap equal split or custom breakdown
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={() => setSplitTargetCapture(null)}
                  style={[styles.closeBtn, { backgroundColor: colors.primarySoft }]}
                  testID="home-split-close-btn"
                >
                  <X color={colors.primaryFill} size={16} />
                </Pressable>
              </View>
              <View style={[styles.routeMerchant, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <Initials label={cap.merchant} />
                <View style={styles.flex}>
                  <Text style={[styles.merchant, { color: colors.text }]} numberOfLines={1}>
                    {cap.merchant}
                  </Text>
                  <Text style={[styles.caption, { color: colors.textMuted }]}>
                    {suggestion?.suggestedCategory ?? 'General'}
                  </Text>
                </View>
                <Amount amountMinor={cap.amountMinor} currency={cap.currency} size="title" align="end" smallCurrency color={colors.primaryFill} />
              </View>

              {oneTap && groups.length > 0 ? (
                <>
                  <Text style={[styles.routeLabel, { color: colors.textMuted }]}>Groups (split equally)</Text>
                  <View style={styles.routeGrid}>
                    {groups.map((g, idx) => (
                      <Tile
                        key={g.id}
                        label={g.name}
                        sub={`${data.groupMembers.filter((m) => m.groupId === g.id).length} members`}
                        onPress={() => void quickSplit({ groupId: g.id })}
                        testID={`home-route-group-${idx}`}
                      />
                    ))}
                  </View>
                </>
              ) : null}

              {oneTap && data.friends.length > 0 ? (
                <>
                  <Text style={[styles.routeLabel, { color: colors.textMuted }]}>Friends (50/50)</Text>
                  <View style={styles.routeGrid}>
                    {data.friends.map((f, idx) => (
                      <Tile
                        key={f.id}
                        label={f.displayName}
                        sub="1:1 Split"
                        onPress={() => void quickSplit({ friendId: f.id })}
                        testID={`home-route-friend-${idx}`}
                      />
                    ))}
                  </View>
                </>
              ) : null}

              <Button
                label="Custom Split (Exact / % / Itemized)"
                testID="home-split-choice-group"
                onPress={() => {
                  setSplitTargetCapture(null);
                  onCaptureShare(cap);
                }}
              />
              <View style={styles.routeActions}>
                <Button
                  label="Personal Only"
                  variant="secondary"
                  style={styles.flex}
                  testID="home-split-choice-personal"
                  onPress={() => {
                    setSplitTargetCapture(null);
                    onCapturePersonal(cap);
                  }}
                />
                <Button
                  label="Review Later"
                  variant="ghost"
                  style={styles.flex}
                  testID="home-split-choice-later"
                  onPress={() => setSplitTargetCapture(null)}
                />
              </View>
            </View>
          );
        })() : null}
      </BottomSheet>
    </ScrollView>

      <View style={styles.fabWrap} pointerEvents="box-none">
        <FloatingActionButton
          icon={<Plus color={colors.onPrimary} size={26} />}
          accessibilityLabel={t(data.locale, 'quickAddBtn')}
          testID="home-fab-btn"
          onPress={() => setQuickAddOpen(true)}
        />
      </View>

      <BottomSheet
        visible={quickAddOpen}
        title={t(data.locale, 'quickAddBtn')}
        onClose={() => setQuickAddOpen(false)}
        testID="home-quick-add-sheet"
      >
        <View style={styles.debugBody}>
          <Button
            label={t(data.locale, 'quickAddBtn')}
            variant="primary"
            icon={<Users color={colors.onPrimary} size={18} />}
            testID="quick-add-expense-btn"
            onPress={() => {
              setQuickAddOpen(false);
              onNavigate({ name: 'addExpense' });
            }}
          />
          <Button
            label={t(data.locale, 'scanReceiptPhotoBtn')}
            variant="secondary"
            icon={<Camera color={colors.secondary} size={18} />}
            testID="home-receipt-ocr-btn"
            onPress={() => {
              setQuickAddOpen(false);
              onNavigate({ name: 'captureHealth' });
            }}
          />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screenBg: {
    flex: 1,
  },
  container: {
    paddingHorizontal: tokens.spacing.md + tokens.spacing.xs,
    paddingTop: tokens.spacing.md,
    paddingBottom: tokens.spacing.xxl * 3, // clears the floating + button
    gap: tokens.spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  logoTile: {
    width: 48,
    height: 48,
    borderRadius: tokens.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  logoDot: {
    position: 'absolute',
    left: 36,
    top: 36,
    width: 14,
    height: 14,
    borderRadius: tokens.radius.pill,
    borderWidth: 2,
  },
  logoLetter: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  welcome: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
  },
  title: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  statusPill: {
    minHeight: 36,
    maxWidth: '60%',
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    paddingHorizontal: tokens.spacing.md - 2,
    paddingVertical: tokens.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  statusDot: {
    width: tokens.spacing.sm,
    height: tokens.spacing.sm,
    borderRadius: tokens.radius.pill,
  },
  statusPillText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
    flexShrink: 1,
  },
  heroCard: {
    borderRadius: tokens.radius.xl,
    borderWidth: 1,
    padding: tokens.spacing.md + tokens.spacing.xs,
    gap: tokens.spacing.sm + 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabel: {
    fontSize: tokens.typography.sizes.caption + 1,
    fontWeight: tokens.typography.weights.bold,
  },
  heroChip: {
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    paddingHorizontal: tokens.spacing.sm + 2,
    paddingVertical: 3,
    overflow: 'hidden',
    alignSelf: 'flex-start',
  },
  heroStatus: {
    marginTop: tokens.spacing.xs,
  },
  frost: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.4,
  },
  heroChipText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  tile: {
    flex: 1,
    borderRadius: tokens.radius.lg - 4,
    padding: tokens.spacing.md - 2,
    gap: tokens.spacing.sm,
  },
  tileLabel: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  dashedCard: {
    borderStyle: 'dashed',
    alignItems: 'center',
    paddingTop: tokens.spacing.lg,
  },
  fabWrap: {
    position: 'absolute',
    right: tokens.spacing.md + tokens.spacing.xs,
    bottom: tokens.spacing.md,
  },
  splitSummaryRow: {
    flexDirection: 'row',
    marginTop: tokens.spacing.sm,
    gap: tokens.spacing.sm + tokens.spacing.xs,
  },
  splitLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  splitDot: {
    width: tokens.spacing.sm,
    height: tokens.spacing.sm,
    borderRadius: tokens.radius.pill,
  },
  caption: {
    fontSize: tokens.typography.sizes.caption,
  },
  syncRow: {
    marginTop: tokens.spacing.xs,
  },
  sectionHeader: {
    marginTop: tokens.spacing.xs,
    gap: tokens.spacing.xs,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  countBadge: {
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
  },
  countBadgeText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  carousel: {
    gap: tokens.spacing.sm,
  },
  captureCard: {
    gap: tokens.spacing.sm + tokens.spacing.xs,
    borderWidth: 1,
    borderRadius: tokens.radius.xl,
    padding: tokens.spacing.md,
  },
  merchantRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: tokens.spacing.xs + 2,
  },
  counter: {
    fontSize: tokens.typography.sizes.caption - 1,
    fontWeight: tokens.typography.weights.semibold,
  },
  statusText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  shrink: { flexShrink: 1 },
  flex: { flex: 1 },
  initials: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    fontSize: tokens.typography.sizes.caption + 1,
    fontWeight: tokens.typography.weights.bold,
  },
  capBtn: {
    flex: 1,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capIgnore: {
    minHeight: 38,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capBtnText: {
    fontSize: tokens.typography.sizes.body - 1,
    fontWeight: tokens.typography.weights.bold,
  },
  activityHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.sm,
  },
  roundBadge: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.xs + 2,
  },
  roundBadgeText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  activityList: { gap: tokens.spacing.sm },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm + tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm + tokens.spacing.xs,
    borderWidth: 1,
    borderRadius: tokens.radius.lg,
  },
  activityRight: { alignItems: 'flex-end' },
  activityLabel: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  routeBody: { gap: tokens.spacing.sm + tokens.spacing.xs },
  routeHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  routeMerchant: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm + tokens.spacing.xs,
    padding: tokens.spacing.md,
    borderWidth: 1,
    borderRadius: tokens.radius.lg,
  },
  routeLabel: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
    letterSpacing: 0.5,
  },
  routeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
  routeTile: {
    flexBasis: '47%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: tokens.spacing.sm + 2,
    borderWidth: 1,
    borderRadius: tokens.radius.md,
  },
  routeActions: { flexDirection: 'row', gap: tokens.spacing.sm },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  captureHeadCopy: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
  merchant: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  suggestionPill: {
    borderRadius: tokens.radius.sm,
    borderWidth: 1,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
    alignSelf: 'flex-start',
  },
  suggestionText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
    alignItems: 'center',
  },
  actionBtn: {
    flexGrow: 1,
  },
  ctaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    alignItems: 'center',
  },
  ctaPrimary: {
    flex: 1,
  },
  debugCard: {
    gap: tokens.spacing.sm,
  },
  debugHeaderBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  debugBody: {
    gap: tokens.spacing.sm,
  },
});
