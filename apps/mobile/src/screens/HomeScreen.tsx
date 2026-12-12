import React, { useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Plus,
  Receipt,
  Users,
} from "lucide-react-native";
import {
  buildDigestSummary,
  computeConvertedNetBalances,
  resolveEffectiveExpenses,
  suggestForMerchant,
  type CaptureRecord,
  type LedgerEntry,
} from "@juvaru/core";
import {
  Amount,
  Avatar,
  Banner,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  FloatingActionButton,
  ListItem,
  Logo,
  SkeletonLoader,
  Toggle,
  tokens,
  useTheme,
} from "@juvaru/ui";
import { t, type TranslationKey } from "../i18n";
import { topGroupsByUsage } from "../utils/topGroups";
import type { AppDataSnapshot, Route } from "../types/navigation";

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
  onNavigate: (route: Route) => void;
  onSyncNow: () => void;
}

const CAPTURE_STATUS_KEY: Record<CaptureRecord["status"], TranslationKey> = {
  DETECTED: "captureStatusDetected",
  PENDING: "captureStatusPending",
  POSTED: "captureStatusPosted",
  REVERSED: "captureStatusReversed",
  REFUNDED: "captureStatusRefunded",
};

function buildSampleCaptures(currency: string): CaptureRecord[] {
  const now = Date.now();
  return [
    {
      id: "sample-cap-1",
      fingerprint: "sample-1",
      sourcePackage: "com.samsung.android.spay",
      amountMinor: 1840,
      currency,
      merchant: "Blue Bottle Coffee",
      cardLast4: "4821",
      status: "POSTED",
      decision: "UNREVIEWED",
      linkedCaptureId: null,
      confidence: 0.96,
      createdAtMs: now - 180_000,
      updatedAtMs: now - 180_000,
    },
    {
      id: "sample-cap-2",
      fingerprint: "sample-2",
      sourcePackage: "com.google.android.apps.walletnfcrel",
      amountMinor: 6420,
      currency,
      merchant: "Trader Joes",
      cardLast4: "4821",
      status: "PENDING",
      decision: "UNREVIEWED",
      linkedCaptureId: null,
      needsDetails: true,
      confidence: 0.72,
      createdAtMs: now - 3_600_000,
      updatedAtMs: now - 3_600_000,
    },
  ];
}

function buildSampleLedgerEntries(
  userId: string,
  currency: string,
): LedgerEntry[] {
  const now = Date.now();
  return [
    {
      id: "sample-exp-1",
      idempotencyKey: "sample-exp-1",
      kind: "EXPENSE",
      groupId: "sample-grp-1",
      friendLinkId: null,
      createdBy: userId,
      amountMinor: 9600,
      currency,
      exchangeRateMicros: 1_000_000,
      splitType: "equal",
      payers: [{ participantId: userId, paidMinor: 9600 }],
      splits: [
        { participantId: userId, shareMinor: 4800 },
        { participantId: "sample-friend-1", shareMinor: 4800 },
      ],
      description: "Groceries & Dinner",
      version: 1,
      createdAtMs: now - 7_200_000,
    },
    {
      id: "sample-exp-2",
      idempotencyKey: "sample-exp-2",
      kind: "EXPENSE",
      groupId: null,
      friendLinkId: "sample-friend-2",
      createdBy: "sample-friend-2",
      amountMinor: 3200,
      currency,
      exchangeRateMicros: 1_000_000,
      splitType: "equal",
      payers: [{ participantId: "sample-friend-2", paidMinor: 3200 }],
      splits: [
        { participantId: userId, shareMinor: 1600 },
        { participantId: "sample-friend-2", shareMinor: 1600 },
      ],
      description: "Cinema Tickets",
      version: 1,
      createdAtMs: now - 86_400_000,
    },
  ];
}

export function HomeScreen({
  data,
  focusedCaptureId,
  onRefresh,
  onToggleTestPkg,
  onDisableDigestMode,
  onCapturePersonal,
  onCapturePerson,
  onCaptureShare,
  onCaptureIgnore,
  onNavigate,
  onSyncNow,
}: HomeScreenProps) {
  const { colors } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const showDeveloperTools = __DEV__ || data.isDebugBuild;

  const [refreshing, setRefreshing] = useState(false);
  const [splitTargetCapture, setSplitTargetCapture] =
    useState<CaptureRecord | null>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [sampleMode, setSampleMode] = useState(false);
  const [simulateLoading, setSimulateLoading] = useState(false);
  const [simulateError, setSimulateError] = useState(false);
  const [simulateOffline, setSimulateOffline] = useState(false);

  const activeLedger = useMemo(
    () =>
      sampleMode
        ? buildSampleLedgerEntries(data.currentUserId, data.homeCurrency)
        : data.ledgerEntries,
    [sampleMode, data.ledgerEntries, data.currentUserId, data.homeCurrency],
  );

  const activeCaptures = useMemo(() => {
    const source = sampleMode
      ? buildSampleCaptures(data.homeCurrency)
      : data.captures;
    return [...source].sort((a, b) => {
      const aUnreviewed = a.decision === "UNREVIEWED" ? 0 : 1;
      const bUnreviewed = b.decision === "UNREVIEWED" ? 0 : 1;
      if (aUnreviewed !== bUnreviewed) return aUnreviewed - bUnreviewed;
      return b.createdAtMs - a.createdAtMs;
    });
  }, [sampleMode, data.captures, data.homeCurrency]);

  const unreviewedCount = useMemo(
    () => activeCaptures.filter((c) => c.decision === "UNREVIEWED").length,
    [activeCaptures],
  );

  const { netHome, owedToYouMinor, youOweMinor } = useMemo(() => {
    const scopeBuckets = new Map<string, LedgerEntry[]>();
    for (const entry of activeLedger) {
      const scopeKey = entry.groupId
        ? `g:${entry.groupId}`
        : entry.friendLinkId
          ? `f:${entry.friendLinkId}`
          : "direct";
      const arr = scopeBuckets.get(scopeKey);
      if (arr) arr.push(entry);
      else scopeBuckets.set(scopeKey, [entry]);
    }
    let owed = 0;
    let owe = 0;
    for (const bucket of scopeBuckets.values()) {
      const scopeNet =
        computeConvertedNetBalances(bucket, data.homeCurrency)[
          data.currentUserId
        ] ?? 0;
      if (scopeNet > 0) owed += scopeNet;
      else if (scopeNet < 0) owe += Math.abs(scopeNet);
    }
    const net =
      computeConvertedNetBalances(activeLedger, data.homeCurrency)[
        data.currentUserId
      ] ?? 0;
    return { netHome: net, owedToYouMinor: owed, youOweMinor: owe };
  }, [activeLedger, data.homeCurrency, data.currentUserId]);

  const netDirection = netHome > 0 ? "owed" : netHome < 0 ? "owe" : "neutral";
  const netLabel =
    netHome > 0
      ? t(data.locale, "homeYouAreOwedLabel")
      : netHome < 0
        ? t(data.locale, "homeYouOweLabel")
        : t(data.locale, "homeAllSettledLabel");

  const recentExpenses = useMemo(
    () =>
      resolveEffectiveExpenses(activeLedger)
        .filter((r) => !r.isDeleted)
        .slice(-5)
        .reverse(),
    [activeLedger],
  );

  const topGroups = useMemo(
    () => topGroupsByUsage(data.groups, data.ledgerEntries),
    [data.groups, data.ledgerEntries],
  );
  const groupNameById = useMemo(
    () => new Map(data.groups.map((g) => [g.id, g.name])),
    [data.groups],
  );

  const digest = useMemo(
    () => buildDigestSummary(activeCaptures, Date.now(), 24),
    [activeCaptures],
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
    <View style={styles.screenBg}>
      <ScrollView
        style={[styles.screenBg, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.container}
        testID="juvaru-home-screen"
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
            <Logo size={28} />
            <Text
              style={[styles.title, { color: colors.text }]}
              testID="juvaru-app-title"
            >
              {t(data.locale, "appName")}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              data.hasNotificationAccess
                ? t(data.locale, "homeCaptureActiveBadge")
                : t(data.locale, "homeCaptureOffBadge")
            }
            onPress={() => onNavigate({ name: "captureOnboarding" })}
            testID="notification-access-status"
            style={({ pressed }) => [
              styles.statusPill,
              {
                backgroundColor: colors.surfaceMuted,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: data.hasNotificationAccess
                    ? colors.positive
                    : colors.warning,
                },
              ]}
            />
            <Text
              style={[styles.statusPillText, { color: colors.text }]}
              numberOfLines={1}
            >
              {data.hasNotificationAccess
                ? t(data.locale, "homeCaptureActiveBadge")
                : t(data.locale, "homeCaptureOffBadge")}
            </Text>
          </Pressable>
        </View>

        {simulateOffline ? (
          <Banner
            tone="warning"
            title={t(data.locale, "homeOfflineBannerTitle")}
            message={t(data.locale, "homeOfflineBannerBody")}
            testID="home-offline-banner"
          />
        ) : null}

        {simulateError ? (
          <Banner
            tone="error"
            title={t(data.locale, "homeErrorBannerTitle")}
            action={
              <Button
                label={t(data.locale, "homeErrorBannerRetry")}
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
            <Card
              testID="balance-summary-card"
              style={[
                styles.heroCard,
                {
                  backgroundColor: colors.primaryFill,
                  borderColor: colors.primaryFill,
                },
              ]}
            >
              <View style={styles.balanceCopy}>
                <Text
                  style={[
                    styles.caption,
                    styles.onFillMuted,
                    { color: colors.onPrimary },
                  ]}
                >
                  {`${t(data.locale, "homeBalanceOverallLabel")} · ${data.homeCurrency}`}
                </Text>
                <Amount
                  amountMinor={netHome}
                  currency={data.homeCurrency}
                  direction={netDirection}
                  label={
                    netHome === 0 ? t(data.locale, "homeAllSettledLabel") : ""
                  }
                  size="display"
                  align="start"
                  inverse
                  testID="home-net-balance-amount"
                />
                {netHome !== 0 ? (
                  <Text
                    style={[styles.heroStatusText, { color: colors.onPrimary }]}
                  >
                    {netLabel}
                  </Text>
                ) : null}
              </View>
            </Card>

            <View style={styles.splitSummaryRow}>
              <View
                style={[
                  styles.splitSummaryBox,
                  { backgroundColor: colors.positiveSoft },
                ]}
              >
                <View style={styles.splitLabelRow}>
                  <View
                    style={[
                      styles.splitDot,
                      { backgroundColor: colors.positive },
                    ]}
                  />
                  <Text style={[styles.caption, { color: colors.positive }]}>
                    {t(data.locale, "homeYouAreOwedLabel")}
                  </Text>
                </View>
                <Amount
                  amountMinor={owedToYouMinor}
                  currency={data.homeCurrency}
                  direction={owedToYouMinor > 0 ? "owed" : "neutral"}
                  label=""
                  align="start"
                  testID="home-owed-to-you-amount"
                />
              </View>
              <View
                style={[
                  styles.splitSummaryBox,
                  { backgroundColor: colors.negativeSoft },
                ]}
              >
                <View style={styles.splitLabelRow}>
                  <View
                    style={[
                      styles.splitDot,
                      { backgroundColor: colors.negative },
                    ]}
                  />
                  <Text style={[styles.caption, { color: colors.negative }]}>
                    {t(data.locale, "homeYouOweLabel")}
                  </Text>
                </View>
                <Amount
                  amountMinor={youOweMinor}
                  currency={data.homeCurrency}
                  direction={youOweMinor > 0 ? "owe" : "neutral"}
                  label=""
                  align="start"
                  testID="home-you-owe-amount"
                />
              </View>
            </View>

            {data.pendingOutboxCount > 0 ? (
              <Button
                label={`${t(data.locale, "homeSyncPendingBtn")} (${data.pendingOutboxCount})`}
                variant="text"
                testID="home-sync-now-btn"
                onPress={onSyncNow}
              />
            ) : null}

            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  {t(data.locale, "pendingInboxTitle")}
                </Text>
                {unreviewedCount > 0 ? (
                  <View
                    style={[
                      styles.countBadge,
                      { backgroundColor: colors.primarySoft },
                    ]}
                    testID="home-itembox-count-badge"
                  >
                    <Text
                      style={[styles.countBadgeText, { color: colors.primary }]}
                    >
                      {`${unreviewedCount} ${
                        unreviewedCount === 1
                          ? t(data.locale, "homeWaitingSingular")
                          : t(data.locale, "homeWaitingPlural")
                      }`}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.caption, { color: colors.textMuted }]}>
                {t(data.locale, "confirmBeforeShareNote")}
              </Text>
            </View>

            {data.digestSettings.enabled ? (
              <Card testID="home-digest-card">
                <Text style={[styles.merchant, { color: colors.text }]}>
                  {t(data.locale, "digestModeTitle")}
                </Text>
                <Text
                  style={[styles.caption, { color: colors.textMuted }]}
                  testID="home-digest-summary-text"
                >
                  {`${digest.captureCount} quiet capture(s) in last 24h${
                    digest.merchants.length > 0
                      ? ` • ${digest.merchants.slice(0, 3).join(", ")}`
                      : ""
                  }`}
                </Text>
                <View style={styles.syncRow}>
                  <Button
                    label={t(data.locale, "instantModeWarningBtn")}
                    variant="secondary"
                    testID="home-switch-instant-btn"
                    onPress={() => void onDisableDigestMode()}
                  />
                </View>
              </Card>
            ) : null}

            <View testID="pending-inbox-list">
              {activeCaptures.length === 0 ? (
                <Card style={styles.emptyCaptureCard} testID="empty-inbox-text">
                  <View
                    style={[
                      styles.emptyCaptureIcon,
                      { backgroundColor: colors.primarySoft },
                    ]}
                  >
                    <Receipt color={colors.primary} size={20} />
                  </View>
                  <View style={styles.emptyCaptureCopy}>
                    <Text style={[styles.merchant, { color: colors.text }]}>
                      {t(data.locale, "captureInboxEmptyTitle")}
                    </Text>
                    <Text style={[styles.caption, { color: colors.textMuted }]}>
                      {t(data.locale, "captureInboxEmptyDesc")}
                    </Text>
                  </View>
                  {!data.hasNotificationAccess ? (
                    <Button
                      label={t(data.locale, "homeCaptureSetupBtn")}
                      variant="secondary"
                      accessibilityLabel={t(
                        data.locale,
                        "authCapturePromptCta",
                      )}
                      testID="open-access-settings-btn"
                      onPress={() => onNavigate({ name: "captureOnboarding" })}
                    />
                  ) : null}
                </Card>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.carousel}
                >
                  {activeCaptures.map((item, idx) => {
                    const suggestion = suggestForMerchant(
                      item.merchant,
                      data.merchantRules,
                    );
                    const isFocused = focusedCaptureId === item.id;
                    const isUnreviewed = item.decision === "UNREVIEWED";
                    return (
                      <Card
                        key={item.id}
                        testID={`capture-card-${idx}`}
                        style={[
                          styles.captureCard,
                          {
                            width: captureCardWidth,
                            borderColor: isFocused
                              ? colors.primary
                              : item.needsDetails
                                ? colors.warning
                                : colors.border,
                          },
                        ]}
                      >
                        <View style={styles.cardTop}>
                          <Avatar name={item.merchant} size={40} />
                          <View style={styles.captureHeadCopy}>
                            <Text
                              style={[
                                styles.merchant,
                                {
                                  color: isFocused
                                    ? colors.primary
                                    : colors.text,
                                },
                              ]}
                              numberOfLines={1}
                              testID={`capture-merchant-${idx}`}
                            >
                              {item.merchant}
                            </Text>
                            <Text
                              style={[
                                styles.caption,
                                {
                                  color: item.needsDetails
                                    ? colors.warning
                                    : colors.textMuted,
                                },
                              ]}
                              testID={`capture-decision-${idx}`}
                            >
                              {item.needsDetails
                                ? `${t(data.locale, "needsDetailsBadge")} · `
                                : ""}
                              {t(data.locale, CAPTURE_STATUS_KEY[item.status])}
                            </Text>
                          </View>
                          <Amount
                            amountMinor={item.amountMinor}
                            currency={item.currency}
                            direction="neutral"
                            testID={`capture-amount-${idx}`}
                          />
                        </View>

                        {suggestion ? (
                          <View
                            style={[
                              styles.suggestionPill,
                              {
                                backgroundColor: colors.secondarySoft,
                                borderColor: colors.secondary,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.suggestionText,
                                { color: colors.secondary },
                              ]}
                              testID={`capture-suggestion-${idx}`}
                            >
                              {`${t(data.locale, "suggestedLabel")}: ${t(
                                data.locale,
                                suggestion.suggestedDecision === "PERSONAL"
                                  ? "personalBtn"
                                  : "homeSplitBtn",
                              )} · ${suggestion.suggestedCategory}`}
                            </Text>
                          </View>
                        ) : null}

                        <View style={styles.actionsRow}>
                          <Button
                            label={t(data.locale, "personalBtn")}
                            variant="secondary"
                            style={styles.actionBtn}
                            disabled={sampleMode}
                            testID={`action-personal-${idx}`}
                            onPress={() => onCapturePersonal(item)}
                          />
                          <Button
                            label={t(data.locale, "homeSplitBtn")}
                            variant="primary"
                            style={styles.actionBtn}
                            disabled={sampleMode}
                            testID={`action-share-${idx}`}
                            onPress={() => setSplitTargetCapture(item)}
                          />
                          <Button
                            label={t(data.locale, "ignoreBtn")}
                            variant="text"
                            disabled={sampleMode || !isUnreviewed}
                            testID={`action-ignore-${idx}`}
                            onPress={() => onCaptureIgnore(item.id)}
                          />
                        </View>
                      </Card>
                    );
                  })}
                </ScrollView>
              )}
            </View>

            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                {t(data.locale, "homeRecentActivityTitle")}
              </Text>
            </View>

            {recentExpenses.length === 0 ? (
              <Card>
                <EmptyState
                  title={t(data.locale, "homeEmptyActivityTitle")}
                  description={t(data.locale, "homeEmptyActivityDesc")}
                  testID="home-empty-activity"
                />
              </Card>
            ) : (
              <Card testID="home-activity-card">
                {recentExpenses.map((resolved, idx) => {
                  const entry = resolved.effectiveEntry;
                  const paidByMe = entry.payers
                    .filter((p) => p.participantId === data.currentUserId)
                    .reduce((acc, p) => acc + p.paidMinor, 0);
                  const myShare = entry.splits
                    .filter((s) => s.participantId === data.currentUserId)
                    .reduce((acc, s) => acc + s.shareMinor, 0);
                  const netEntry = paidByMe - myShare;
                  const rowDirection =
                    netEntry > 0 ? "owed" : netEntry < 0 ? "owe" : "neutral";
                  const rowLabel =
                    netEntry > 0
                      ? t(data.locale, "homeYouLentLabel")
                      : netEntry < 0
                        ? t(data.locale, "homeYouBorrowedLabel")
                        : t(data.locale, "homeNotInvolvedLabel");

                  return (
                    <ListItem
                      key={resolved.rootId}
                      left={<Avatar name={entry.description} size={36} />}
                      title={entry.description}
                      subtitle={`${
                        entry.groupId
                          ? (groupNameById.get(entry.groupId) ?? "")
                          : t(data.locale, "homeWithFriendLabel")
                      } · ${new Date(entry.createdAtMs).toLocaleDateString(
                        data.locale,
                        {
                          month: "short",
                          day: "numeric",
                        },
                      )}${resolved.isDisputed ? " · Disputed" : ""}`}
                      testID={`home-activity-item-${idx}`}
                      right={
                        <Amount
                          amountMinor={
                            netEntry !== 0 ? netEntry : entry.amountMinor
                          }
                          currency={entry.currency}
                          direction={rowDirection}
                          label={rowLabel}
                        />
                      }
                      onPress={
                        sampleMode
                          ? undefined
                          : () =>
                              onNavigate({
                                name: "expenseDetail",
                                rootEntryId: resolved.rootId,
                              })
                      }
                    />
                  );
                })}
              </Card>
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
                {t(data.locale, "homeDebugExpandLabel")}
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
                  label={t(data.locale, "homeDebugSampleToggle")}
                  value={sampleMode}
                  testID="home-debug-sample-toggle"
                  onValueChange={setSampleMode}
                />
                <Toggle
                  label={t(data.locale, "homeDebugLoadingToggle")}
                  value={simulateLoading}
                  testID="home-debug-loading-toggle"
                  onValueChange={setSimulateLoading}
                />
                <Toggle
                  label={t(data.locale, "homeDebugErrorToggle")}
                  value={simulateError}
                  testID="home-debug-error-toggle"
                  onValueChange={setSimulateError}
                />
                <Toggle
                  label={t(data.locale, "authOfflinePreviewToggle")}
                  value={simulateOffline}
                  testID="home-debug-offline-toggle"
                  onValueChange={setSimulateOffline}
                />
                <Toggle
                  label={`Debug Shell Allowlist: ${data.testPkgAllowed ? "ON" : "OFF"}`}
                  value={data.testPkgAllowed}
                  testID="toggle-debug-allowlist-btn"
                  onValueChange={onToggleTestPkg}
                />
                <View style={styles.ctaRow}>
                  <Chip
                    label="Design Playground"
                    tone="secondary"
                    testID="open-playground-btn"
                    onPress={() => onNavigate({ name: "playground" })}
                  />
                </View>
              </View>
            ) : null}
          </Card>
        ) : null}

        <BottomSheet
          visible={splitTargetCapture !== null}
          title={t(data.locale, "homeSplitBtn")}
          onClose={() => setSplitTargetCapture(null)}
          testID="home-split-choice-sheet"
        >
          {splitTargetCapture ? (
            <View style={styles.debugBody}>
              <Button
                label={t(data.locale, "shareBtn")}
                variant="primary"
                testID="home-split-choice-group"
                onPress={() => {
                  const cap = splitTargetCapture;
                  setSplitTargetCapture(null);
                  onCaptureShare(cap);
                }}
              />
              <Button
                label={t(data.locale, "personBtn")}
                variant="secondary"
                testID="home-split-choice-person"
                onPress={() => {
                  const cap = splitTargetCapture;
                  setSplitTargetCapture(null);
                  onCapturePerson(cap);
                }}
              />
            </View>
          ) : null}
        </BottomSheet>
      </ScrollView>

      <View style={styles.fabSlot} pointerEvents="box-none">
        <FloatingActionButton
          icon={<Plus color={colors.onPrimary} size={24} />}
          accessibilityLabel={t(data.locale, "quickAddBtn")}
          testID="quick-add-expense-btn"
          onPress={() => setAddSheetOpen(true)}
        />
      </View>

      <BottomSheet
        visible={addSheetOpen}
        title={t(data.locale, "homeAddSheetTitle")}
        onClose={() => setAddSheetOpen(false)}
        testID="home-add-sheet"
      >
        <View>
          {topGroups.map((group, idx) => (
            <ListItem
              key={group.id}
              left={
                <View
                  style={[
                    styles.sheetIcon,
                    { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <Users color={colors.primary} size={18} />
                </View>
              }
              title={group.name}
              testID={`home-add-group-${idx}`}
              onPress={() => {
                setAddSheetOpen(false);
                onNavigate({
                  name: "addExpense",
                  defaultGroupId: group.id,
                  initialShareScope: "group",
                });
              }}
            />
          ))}
          <ListItem
            left={
              <View
                style={[
                  styles.sheetIcon,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Plus color={colors.text} size={18} />
              </View>
            }
            title={t(data.locale, "homeAddOtherTarget")}
            testID="home-add-other"
            onPress={() => {
              setAddSheetOpen(false);
              onNavigate({ name: "addExpense" });
            }}
          />
          <ListItem
            left={
              <View
                style={[
                  styles.sheetIcon,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Camera color={colors.text} size={18} />
              </View>
            }
            title={t(data.locale, "scanReceiptPhotoBtn")}
            testID="home-receipt-ocr-btn"
            onPress={() => {
              setAddSheetOpen(false);
              onNavigate({ name: "captureHealth" });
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
    padding: tokens.spacing.md,
    paddingBottom: tokens.spacing.xxl * 2,
    gap: tokens.spacing.md,
  },
  fabSlot: {
    position: "absolute",
    right: tokens.spacing.md,
    bottom: tokens.spacing.md,
  },
  sheetIcon: {
    width: 36,
    height: 36,
    borderRadius: tokens.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCaptureCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.spacing.md,
  },
  emptyCaptureIcon: {
    width: 40,
    height: 40,
    borderRadius: tokens.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCaptureCopy: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
  onFillMuted: {
    opacity: 0.8,
  },
  statusDot: {
    width: tokens.spacing.sm,
    height: tokens.spacing.sm,
    borderRadius: tokens.radius.pill,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: tokens.spacing.sm,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.spacing.sm,
  },
  title: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
  },
  statusPill: {
    minHeight: 32,
    maxWidth: "60%",
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: tokens.spacing.xs,
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.spacing.xs,
  },
  statusPillText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
    flexShrink: 1,
  },
  heroCard: {
    gap: tokens.spacing.md,
    paddingVertical: tokens.spacing.lg,
  },
  balanceCopy: {
    gap: tokens.spacing.xs,
  },
  heroStatusText: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.medium,
  },
  splitSummaryRow: {
    flexDirection: "row",
    gap: tokens.spacing.sm,
  },
  splitSummaryBox: {
    flex: 1,
    gap: tokens.spacing.xs,
    alignItems: "flex-start",
    borderRadius: tokens.radius.md,
    padding: tokens.spacing.md,
  },
  splitLabelRow: {
    flexDirection: "row",
    alignItems: "center",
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
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacing.sm,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  countBadge: {
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
  },
  countBadgeText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
  },
  carousel: {
    gap: tokens.spacing.sm,
  },
  captureCard: {
    gap: tokens.spacing.sm,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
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
    alignSelf: "flex-start",
  },
  suggestionText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: tokens.spacing.xs,
    alignItems: "center",
  },
  actionBtn: {
    flexGrow: 1,
  },
  ctaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: tokens.spacing.sm,
    alignItems: "center",
  },
  debugCard: {
    gap: tokens.spacing.sm,
  },
  debugHeaderBtn: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  debugBody: {
    gap: tokens.spacing.sm,
  },
});
