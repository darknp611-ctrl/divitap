import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  balanceTone,
  computeConvertedNetBalances,
  listUnconvertedCurrencies,
  resolveEffectiveExpenses,
  splitEqual,
  suggestForMerchant,
  withinLast24h,
  type CaptureRecord,
  type LedgerEntry,
} from '@divitap/core';
import {
  Banner,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  SkeletonLoader,
  Toggle,
  tokens,
  type,
  useTheme,
} from '@divitap/ui';
import { HeroCard } from '../components/HeroCard';
import type { FlightRect } from '../components/CaptureFlight';
import { ProfileBadge } from '../components/ProfileBadge';
import { useCountUp } from '../components/useCountUp';
import { t } from '../i18n';
import { confirmDestructive } from '../utils/confirm';
import { Icon, type IconName } from '../components/Icon';
import { categoryFromLabel, detectCategory, type CategoryMatch } from '../data/categories';
import { withAlpha } from '../utils/color';
import { createUuidV4 } from '../utils/formatting';
import { CURRENCY_OPTIONS, formatMoney } from '../utils/money';
import type { AppDataSnapshot, Route } from '../types/navigation';

export interface HomeScreenProps {
  data: AppDataSnapshot;
  focusedCaptureId?: string;
  onRefresh: () => void;
  onToggleTestPkg: (enabled: boolean) => void;
  onCapturePersonal: (capture: CaptureRecord) => void | Promise<void>;
  onCapturePerson: (capture: CaptureRecord) => void;
  onCaptureShare: (capture: CaptureRecord) => void;
  onCaptureIgnore: (captureId: string) => void | Promise<void>;
  /** Flies a copy of the card to the bin or a tab; resolves when it has landed. */
  onFly: (capture: CaptureRecord, from: FlightRect | null, target: 'trash' | 'personal') => Promise<void>;
  /** Where the card was when Split was tapped: it flies from there once the split is saved. */
  onSplitOpened: (captureId: string, from: FlightRect | null) => void;
  /** Trash bin "Restore": puts an ignored capture back into the Item box. */
  onCaptureRestore: (captureId: string) => void;
  onCaptureDelete: (captureIds: string[]) => void;
  /** One-tap split from the Route & Split sheet: saves the expense and marks the capture shared. */
  onSaveCaptureExpense: (entry: LedgerEntry, captureId: string) => Promise<void>;
  onChangeHomeCurrency: (currency: string) => void;
  onNavigate: (route: Route) => void;
  onSyncNow: () => void;
  /** Set when the Free plan's monthly captured-payment limit is used up; shows an Upgrade banner. */
  captureLimitMessage?: string;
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

const SIM_PREFIX = 'sim-';

function sourceLabel(pkg: string): string {
  if (pkg.includes('walletnfcrel')) return 'Google Wallet';
  if (pkg.includes('spay')) return 'Samsung Wallet';
  return 'Bank Alert';
}

function agoLabel(ms: number): string {
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

/** Colours for a category from the design tokens, for the active theme. */
function catColors(match: CategoryMatch, categories: ReturnType<typeof useTheme>['categories']) {
  return categories[match.category.key];
}

function CategoryTile({ match, size = 40 }: { match: CategoryMatch; size?: number }) {
  const { colors, categories } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: catColors(match, categories).fill,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={match.sub.icon} size={Math.round(size * 0.5)} color={colors.background} />
    </View>
  );
}


export function HomeScreen({
  data,
  focusedCaptureId,
  onRefresh,
  onToggleTestPkg,
  onCapturePersonal,
  onCaptureShare,
  onCaptureIgnore,
  onFly,
  onSplitOpened,
  onCaptureRestore,
  onCaptureDelete,
  onSaveCaptureExpense,
  onChangeHomeCurrency,
  onNavigate,
  onSyncNow,
  captureLimitMessage,
}: HomeScreenProps) {
  const { colors, categories, reduceMotion } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const showDeveloperTools = __DEV__ || data.isDebugBuild;

  const [refreshing, setRefreshing] = useState(false);
  const [splitTargetCapture, setSplitTargetCapture] = useState<CaptureRecord | null>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [sampleMode, setSampleMode] = useState(false);
  const [simulateLoading, setSimulateLoading] = useState(false);
  const [simulateError, setSimulateError] = useState(false);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [simCaptures, setSimCaptures] = useState<CaptureRecord[]>([]);
  // Trash "Delete" only hides the row on this device for now: captures have no hard-delete path yet.
  const [hiddenTrashIds, setHiddenTrashIds] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [leavingId, setLeavingId] = useState<string | null>(null);

  const toastOpacity = useRef(new Animated.Value(0)).current;
  // Moves on with every refresh, so an entry leaves the list when its 24 hours are over.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => setNowMs(Date.now()), [data]);
  const cardRefs = useRef(new Map<string, React.ComponentRef<typeof View>>());
  const trashPop = useRef(new Animated.Value(1)).current;
  const fabSpin = useRef(new Animated.Value(0)).current;

  const showToast = (message: string) => {
    setToast(message);
    toastOpacity.setValue(0);
    Animated.sequence([
      Animated.timing(toastOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.delay(1800),
      Animated.timing(toastOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => setToast(null));
  };

  const activeLedger = useMemo(
    () =>
      sampleMode
        ? buildSampleLedgerEntries(data.currentUserId, data.homeCurrency)
        : data.ledgerEntries,
    [sampleMode, data.ledgerEntries, data.currentUserId, data.homeCurrency]
  );

  const activeCaptures = useMemo(() => {
    const source = sampleMode ? buildSampleCaptures(data.homeCurrency) : data.captures;
    // Only captures still waiting for a decision belong in the Item box.
    const waiting = source
      .filter((c) => c.decision === 'UNREVIEWED')
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    return sampleMode ? waiting : [...simCaptures, ...waiting];
  }, [sampleMode, data.captures, data.homeCurrency, simCaptures]);

  const trashed = useMemo(
    () =>
      data.captures
        .filter((c) => c.decision === 'IGNORED' && !hiddenTrashIds.includes(c.id))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [data.captures, hiddenTrashIds]
  );

  useEffect(() => {
    if (reduceMotion || trashed.length === 0) return;
    trashPop.setValue(1.35);
    Animated.spring(trashPop, { toValue: 1, friction: 4, tension: 180, useNativeDriver: true }).start();
  }, [trashed.length, trashPop, reduceMotion]);

  const unreviewedCount = activeCaptures.length;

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
        computeConvertedNetBalances(bucket, data.homeCurrency, activeLedger)[data.currentUserId] ?? 0;
      if (scopeNet > 0) owed += scopeNet;
      else if (scopeNet < 0) owe += Math.abs(scopeNet);
    }
    const net =
      computeConvertedNetBalances(activeLedger, data.homeCurrency)[data.currentUserId] ?? 0;
    return { netHome: net, owedToYouMinor: owed, youOweMinor: owe };
  }, [activeLedger, data.homeCurrency, data.currentUserId]);
  const unconverted = useMemo(
    () => listUnconvertedCurrencies(activeLedger, data.homeCurrency),
    [activeLedger, data.homeCurrency]
  );
  const netShown = useCountUp(Math.abs(netHome));
  const owedShown = useCountUp(owedToYouMinor);
  const oweShown = useCountUp(youOweMinor);

  const balanceColor = { positive: colors.balancePositive, negative: colors.balanceNegative, neutral: colors.onPrimary }[balanceTone(netHome)];
  const groupCount = data.groups.filter((g) => !g.archivedAt).length;
  const netStatus =
    netHome > 0
      ? `Net positive across ${groupCount} group${groupCount === 1 ? '' : 's'}`
      : netHome < 0
      ? `Net negative across ${groupCount} group${groupCount === 1 ? '' : 's'}`
      : t(data.locale, 'homeAllSettledLabel');

  const recentExpenses = useMemo(
    () => {
      // By when the expense was made: editing an old one doesn't bring it back.
      const madeAt = new Map(activeLedger.map((e) => [e.id, e.createdAtMs]));
      return withinLast24h(
        resolveEffectiveExpenses(activeLedger)
          .filter((r) => !r.isDeleted)
          .map((r) => ({ ...r, createdAtMs: madeAt.get(r.rootId) ?? r.effectiveEntry.createdAtMs })),
        nowMs
      ).reverse();
    },
    [activeLedger, nowMs]
  );


  const handlePullRefresh = () => {
    setRefreshing(true);
    Promise.resolve(onRefresh()).finally(() => setRefreshing(false));
  };

  // Mockup: the card is 100% minus 36px so the next card peeks in; 20px page margins, 12px gap.
  const gap = 12;
  const captureCardWidth = activeCaptures.length > 1 ? screenWidth - 40 - 36 : screenWidth - 40;

  const toggleQuickAdd = (open: boolean) => {
    setQuickAddOpen(open);
    Animated.timing(fabSpin, { toValue: open ? 1 : 0, duration: 220, useNativeDriver: true }).start();
  };

  const measureCard = (id: string) =>
    new Promise<FlightRect | null>((resolve) => {
      const card = cardRefs.current.get(id);
      if (card) card.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
      else resolve(null);
    });

  // A copy of the card flies to its target, then the decision is applied. The card stays hidden until that is done.
  const decide = async (item: CaptureRecord, target: 'trash' | 'personal', apply: () => void | Promise<void>) => {
    if (leavingId) return;
    const from = reduceMotion ? null : await measureCard(item.id);
    setLeavingId(item.id);
    try {
      if (from) await onFly(item, from, target);
      if (item.id.startsWith(SIM_PREFIX)) {
        setSimCaptures((prev) => prev.filter((c) => c.id !== item.id));
        showToast('Simulated alert: nothing was saved');
      } else {
        await apply();
      }
    } catch {
      // The save already told the person it failed; the card comes back.
    } finally {
      setLeavingId(null);
    }
  };

  const openSplit = async (item: CaptureRecord) => {
    onSplitOpened(item.id, await measureCard(item.id));
    setSplitTargetCapture(item);
  };

  const money = (minor: number, cur = data.homeCurrency) => formatMoney(minor, cur);

  // On narrow phones the pill keeps only the status word ("off", "active") so the name keeps its room.
  const fullCaptureLabel = t(data.locale, data.hasNotificationAccess ? 'homeCaptureActiveBadge' : 'homeCaptureOffBadge');
  const captureBadgeLabel = screenWidth < 400 ? (fullCaptureLabel.split(' ').pop() ?? fullCaptureLabel) : fullCaptureLabel;

  return (
    <View style={styles.screenBg}>
      <ScrollView
        style={styles.screenBg}
        contentContainerStyle={styles.container}
        testID="divitap-home-screen"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handlePullRefresh} tintColor={colors.primary} />
        }
      >
        <View style={[styles.header, { borderBottomColor: withAlpha(colors.primary, 0.3) }]}>
          <View style={styles.brandRow}>
            <ProfileBadge picture={data.profile.picture} name={data.authEmail ? data.currentUserName : t(data.locale, 'appName')} live={data.hasNotificationAccess} />
            <View style={styles.flex}>
              <Text style={[type.labelSm, { color: colors.primary }]}>{t(data.locale, 'homeWelcomeBack')}</Text>
              <Text style={[type.headlineLg, { color: colors.text }]} numberOfLines={1} testID="divitap-app-title">
                {data.authEmail ? data.currentUserName : t(data.locale, 'appName')}
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              data.hasNotificationAccess ? t(data.locale, 'homeCaptureActiveBadge') : t(data.locale, 'homeCaptureOffBadge')
            }
            onPress={() => onNavigate({ name: 'captureOnboarding' })}
            testID="notification-access-status"
            style={({ pressed }) => [
              styles.statusPill,
              {
                backgroundColor: data.hasNotificationAccess ? withAlpha(colors.primary, 0.16) : colors.surfaceHigh,
                borderColor: data.hasNotificationAccess ? withAlpha(colors.primary, 0.55) : colors.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: data.hasNotificationAccess ? colors.primary : colors.textMuted },
              ]}
            />
            <Text
              style={[type.labelLg, { color: data.hasNotificationAccess ? colors.primary : colors.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {captureBadgeLabel}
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

        {captureLimitMessage ? (
          <Banner
            tone="info"
            title={captureLimitMessage}
            testID="home-capture-limit-banner"
            action={
              <Button
                label="Upgrade"
                variant="secondary"
                testID="home-capture-limit-upgrade-btn"
                accessibilityLabel="Upgrade to DiviTap Premium"
                onPress={() => onNavigate({ name: 'paywall', reason: 'captureNotifications' })}
              />
            }
          />
        ) : null}

        {simulateLoading ? (
          <Card testID="home-loading-card">
            <SkeletonLoader lines={4} height={22} />
          </Card>
        ) : (
          <>
            <HeroCard style={styles.heroCard} testID="balance-summary-card">
              <View style={styles.heroTopRow}>
                <Text style={[type.titleMd, { color: colors.onPrimary }]}>{t(data.locale, 'homeBalanceOverallLabel')}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Display currency"
                  onPress={() => setCurrencyOpen(true)}
                  testID="home-currency-btn"
                  style={[styles.heroChip, { backgroundColor: withAlpha(colors.onPrimary, 0.12) }]}
                >
                  <Text style={[type.labelLg, { color: colors.onPrimary }]}>{data.homeCurrency}</Text>
                  <Icon name="expand-more" size={16} color={colors.onPrimary} />
                </Pressable>
              </View>
              <Text style={[type.displayLgMobile, { color: balanceColor }, netHome > 0 && [styles.netPanel, { backgroundColor: colors.onPrimary }]]} testID="home-net-balance-amount">
                {`${netHome > 0 ? '+' : netHome < 0 ? '-' : ''}${money(netShown).replace(' ', '')}`}
              </Text>
              <View style={[styles.heroChip, styles.heroStatus, { backgroundColor: withAlpha(colors.onPrimary, 0.12) }]}>
                <Icon name="trending-up" size={16} color={colors.onPrimary} />
                <Text style={[type.labelLg, { color: colors.onPrimary }]}>{netStatus}</Text>
              </View>
              {unconverted.length > 0 ? (
                <Text style={[type.bodySm, { color: colors.onPrimary }]} testID="home-not-converted">
                  {t(data.locale, 'balanceNotConverted').replace('{currencies}', unconverted.join(', '))}
                </Text>
              ) : null}

              <View style={styles.splitSummaryRow}>
                <View style={[styles.tile, { backgroundColor: colors.owed }]}>
                  <View style={styles.splitLabelRow}>
                    <View style={[styles.splitDot, { backgroundColor: colors.onOwed }]} />
                    <Text style={[type.labelLg, { color: colors.onOwed }]}>{t(data.locale, 'homeYouAreOwedLabel')}</Text>
                  </View>
                  <Text style={[type.headlineLg, { color: colors.onOwed }]} testID="home-owed-to-you-amount">
                    {money(owedShown).replace(' ', '')}
                  </Text>
                </View>
                <View style={[styles.tile, { backgroundColor: colors.owe }]}>
                  <View style={styles.splitLabelRow}>
                    <View style={[styles.splitDot, { backgroundColor: colors.onOwe }]} />
                    <Text style={[type.labelLg, { color: colors.onOwe }]}>{t(data.locale, 'homeYouOweLabel')}</Text>
                  </View>
                  <Text style={[type.headlineLg, { color: colors.onOwe }]} testID="home-you-owe-amount">
                    {money(oweShown).replace(' ', '')}
                  </Text>
                </View>
              </View>

              {data.pendingOutboxCount > 0 ? (
                <View style={styles.syncRow}>
                  <Button
                    label={`${t(data.locale, 'homeSyncPendingBtn')} (${data.pendingOutboxCount})`}
                    variant="secondary"
                    testID="home-sync-now-btn"
                    onPress={onSyncNow}
                  />
                </View>
              ) : null}
            </HeroCard>

            <View style={styles.boxHeader}>
              <Text style={[type.headlineLg, { color: colors.text }]}>{t(data.locale, 'pendingInboxTitle')}</Text>
              {unreviewedCount > 0 ? (
                <View
                  style={[styles.pillBadge, { backgroundColor: colors.primaryContainer, borderColor: withAlpha(colors.primary, 0.4) }]}
                  testID="home-itembox-count-badge"
                >
                  <Text style={[type.labelLg, { color: colors.onPrimaryContainer }]}>
                    {`${unreviewedCount} ${
                      unreviewedCount === 1 ? t(data.locale, 'homeWaitingSingular') : t(data.locale, 'homeWaitingPlural')
                    }`}
                  </Text>
                </View>
              ) : null}
              {unreviewedCount > 0 ? (
                <View style={[styles.pillBadge, { backgroundColor: colors.surfaceHigh, borderColor: colors.border }]}>
                  <Text style={[type.monoSm, { color: colors.textMuted }]}>
                    {Math.min(cardIndex + 1, unreviewedCount)}/{unreviewedCount}
                  </Text>
                </View>
              ) : null}
              <View style={styles.flex} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Trash bin"
                onPress={() => setTrashOpen(true)}
                testID="home-trash-btn"
                style={[
                  styles.pillBadge,
                  trashed.length > 0
                    ? { backgroundColor: colors.oweContainer, borderColor: withAlpha(colors.owe, 0.4) }
                    : { backgroundColor: colors.surfaceHigh, borderColor: colors.border },
                ]}
              >
                <Animated.View style={[styles.trashInner, { transform: [{ scale: trashPop }] }]}>
                  <Icon name="delete" size={16} color={trashed.length > 0 ? colors.owe : colors.textMuted} />
                  <Text style={[type.labelLg, { color: trashed.length > 0 ? colors.owe : colors.textMuted }]}>{trashed.length}</Text>
                </Animated.View>
              </Pressable>
            </View>
            <Text style={[type.bodyMd, styles.caption, { color: colors.textMuted }]}>
              {t(data.locale, 'confirmBeforeShareNote')}
            </Text>

            <View testID="pending-inbox-list">
              {activeCaptures.length === 0 ? (
                <Card style={styles.marginX}>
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
                  snapToInterval={captureCardWidth + gap}
                  decelerationRate="fast"
                  contentContainerStyle={[styles.carousel, { gap }]}
                  onMomentumScrollEnd={(e) =>
                    setCardIndex(Math.round(e.nativeEvent.contentOffset.x / (captureCardWidth + gap)))
                  }
                >
                  {activeCaptures.map((item, idx) => {
                    const suggestion = suggestForMerchant(item.merchant, data.merchantRules);
                    const match = suggestion
                      ? categoryFromLabel(suggestion.suggestedCategory, item.merchant)
                      : detectCategory(item.merchant);
                    const cat = catColors(match, categories);
                    const isFocused = focusedCaptureId === item.id;
                    return (
                      <View
                        key={item.id}
                        ref={(node) => {
                          if (node) cardRefs.current.set(item.id, node);
                          else cardRefs.current.delete(item.id);
                        }}
                        collapsable={false}
                        testID={`capture-card-${idx}`}
                        style={[
                          styles.captureCard,
                          {
                            width: captureCardWidth,
                            backgroundColor: cat.container,
                            borderColor: isFocused ? colors.primary : withAlpha(cat.fill, 0.4),
                          },
                          leavingId === item.id ? styles.leaving : null,
                        ]}
                      >
                        <View style={styles.cardTop}>
                          <View style={[styles.sourcePill, { backgroundColor: withAlpha(colors.background, 0.5) }]}>
                            <Icon name="notifications-none" size={14} color={cat.onContainer} />
                            <Text style={[type.labelSm, { color: cat.onContainer }]} numberOfLines={1}>
                              {`${sourceLabel(item.sourcePackage)} • ${agoLabel(item.createdAtMs)}`}
                            </Text>
                          </View>
                          <View style={[styles.catPill, { backgroundColor: withAlpha(cat.fill, 0.2) }]}>
                            <Text style={[type.labelSm, { color: cat.onContainer }]} numberOfLines={1}>
                              {match.category.label}
                            </Text>
                          </View>
                        </View>
                        <View style={[styles.rule, { backgroundColor: withAlpha(cat.fill, 0.3) }]} />
                        <View style={styles.cardMain}>
                          <CategoryTile match={match} size={48} />
                          <View style={styles.flex}>
                            <Text style={[type.headlineSm, { color: colors.text }]} numberOfLines={2} testID={`capture-merchant-${idx}`}>
                              {item.merchant}
                            </Text>
                            <Text style={[type.bodySm, { color: cat.onContainer }]} numberOfLines={2} testID={`capture-decision-${idx}`}>
                              {item.needsDetails ? `${t(data.locale, 'needsDetailsBadge')} • ` : ''}
                              {match.sub.label} • Auto-detected
                            </Text>
                            {suggestion ? (
                              <Text style={[type.labelSm, { color: cat.onContainer }]} numberOfLines={1} testID={`capture-suggestion-${idx}`}>
                                {`${t(data.locale, 'suggestedLabel')}: ${suggestion.suggestedDecision} • ${suggestion.suggestedCategory}`}
                              </Text>
                            ) : null}
                          </View>
                          <View style={[styles.amountChip, { backgroundColor: withAlpha(colors.text, 0.1), borderColor: withAlpha(colors.text, 0.2) }]}>
                            <Text style={[type.titleMd, { color: colors.text }]} testID={`capture-amount-${idx}`}>
                              {money(item.amountMinor, item.currency)}
                            </Text>
                          </View>
                        </View>
                        <View style={[styles.rule, { backgroundColor: withAlpha(cat.fill, 0.3) }]} />
                        <View style={styles.actionsRow}>
                          <Pressable
                            accessibilityRole="button"
                            disabled={sampleMode}
                            onPress={() => void decide(item, 'personal', () => onCapturePersonal(item))}
                            style={[styles.capBtn, { backgroundColor: colors.pending }]}
                            testID={`action-personal-${idx}`}
                          >
                            <Text style={[type.labelLg, { color: colors.onPending }]}>{t(data.locale, 'personalBtn')}</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            disabled={sampleMode}
                            onPress={() => void openSplit(item)}
                            style={[styles.capBtn, { backgroundColor: colors.primaryFill }]}
                            testID={`action-share-${idx}`}
                          >
                            <Text style={[type.labelLg, { color: colors.onPrimary }]}>{t(data.locale, 'homeSplitBtn')}</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            disabled={sampleMode}
                            onPress={() => void decide(item, 'trash', () => onCaptureIgnore(item.id))}
                            style={[styles.capBtn, { backgroundColor: colors.error }]}
                            testID={`action-ignore-${idx}`}
                          >
                            <Text style={[type.labelLg, { color: colors.onError }]}>{t(data.locale, 'ignoreBtn')}</Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </View>

            <View style={styles.activityHead}>
              <Text style={[type.headlineLg, styles.flex, { color: colors.text }]}>{t(data.locale, 'homeRecentActivityTitle')}</Text>
              {recentExpenses.length > 0 ? (
                <View style={[styles.pillBadge, { backgroundColor: colors.primaryContainer, borderColor: withAlpha(colors.primary, 0.4) }]}>
                  <Text style={[type.labelLg, { color: colors.onPrimaryContainer }]}>{recentExpenses.length}</Text>
                </View>
              ) : null}
            </View>

            {recentExpenses.length === 0 ? (
              <Card style={styles.marginX}>
                <Text style={[type.bodyMd, styles.emptyActivity, { color: colors.textMuted }]} testID="home-empty-activity">
                  {t(data.locale, 'homeNoActivity24h')}
                </Text>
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
                  const rowColor = netEntry > 0 ? colors.owed : netEntry < 0 ? colors.owe : colors.textMuted;
                  const scope = entry.groupId
                    ? data.groups.find((g) => g.id === entry.groupId)?.name ?? 'Group'
                    : entry.friendLinkId
                    ? data.friends.find((f) => f.id === entry.friendLinkId)?.displayName ?? 'Friend'
                    : 'Direct';
                  const payerNote = paidByMe > 0 ? 'You paid' : `Split ${entry.splitType ?? 'equal'}`;
                  const match = categoryFromLabel(entry.category, entry.description);
                  return (
                    <Pressable
                      key={resolved.rootId}
                      accessibilityRole="button"
                      disabled={sampleMode}
                      onPress={() => onNavigate({ name: 'expenseDetail', rootEntryId: resolved.rootId })}
                      style={[styles.activityRow, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
                      testID={`home-activity-item-${idx}`}
                    >
                      <CategoryTile match={match} size={48} />
                      <View style={styles.flex}>
                        <Text style={[type.titleMd, { color: colors.text }]} numberOfLines={2}>
                          {entry.description}
                        </Text>
                        <Text style={[type.bodyMd, { color: colors.textMuted }]} numberOfLines={1}>
                          {`${scope} • ${payerNote}${resolved.isDisputed ? ' • Disputed' : ''}`}
                        </Text>
                      </View>
                      <Text style={[type.titleMd, { color: rowColor }]}>
                        {netEntry === 0
                          ? money(entry.amountMinor, entry.currency)
                          : formatMoney(netEntry, entry.currency, 'auto').replace(' ', '')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}

        {showDeveloperTools ? (
          <Card style={styles.marginX} testID="home-debug-card">
            <Pressable
              accessibilityRole="button"
              onPress={() => setDebugOpen((prev) => !prev)}
              testID="home-debug-toggle-header"
              style={styles.debugHeaderBtn}
            >
              <Text style={[type.bodySm, { color: colors.textMuted }]}>{t(data.locale, 'homeDebugExpandLabel')}</Text>
              <Icon name={debugOpen ? 'expand-less' : 'expand-more'} size={18} color={colors.textMuted} />
            </Pressable>
            {debugOpen ? (
              <View style={styles.debugBody}>
                <Toggle label={t(data.locale, 'homeDebugSampleToggle')} value={sampleMode} testID="home-debug-sample-toggle" onValueChange={setSampleMode} />
                <Toggle label={t(data.locale, 'homeDebugLoadingToggle')} value={simulateLoading} testID="home-debug-loading-toggle" onValueChange={setSimulateLoading} />
                <Toggle label={t(data.locale, 'homeDebugErrorToggle')} value={simulateError} testID="home-debug-error-toggle" onValueChange={setSimulateError} />
                <Toggle label={t(data.locale, 'authOfflinePreviewToggle')} value={simulateOffline} testID="home-debug-offline-toggle" onValueChange={setSimulateOffline} />
                <Toggle
                  label={`Debug Shell Allowlist: ${data.testPkgAllowed ? 'ON' : 'OFF'}`}
                  value={data.testPkgAllowed}
                  testID="toggle-debug-allowlist-btn"
                  onValueChange={onToggleTestPkg}
                />
                <View style={styles.ctaRow}>
                  <Chip label="Design Playground" tone="secondary" testID="open-playground-btn" onPress={() => onNavigate({ name: 'playground' })} />
                </View>
              </View>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>

      {toast ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.toast, { backgroundColor: colors.surfaceHigh, borderColor: colors.border, opacity: toastOpacity }]}
        >
          <Text style={[type.labelLg, { color: colors.text }]}>{toast}</Text>
        </Animated.View>
      ) : null}

      <View style={styles.fabWrap} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(data.locale, 'quickAddBtn')}
          testID="home-fab-btn"
          onPress={() => toggleQuickAdd(!quickAddOpen)}
          style={[styles.fab, { backgroundColor: colors.primaryFill, shadowColor: colors.primary }]}
        >
          <Animated.View
            style={{ transform: [{ rotate: fabSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }] }}
          >
            <Icon name="add" size={30} color={colors.onPrimary} />
          </Animated.View>
        </Pressable>
      </View>

      <BottomSheet
        visible={currencyOpen}
        title="Display currency"
        subtitle="Applies to balances and activity"
        onClose={() => setCurrencyOpen(false)}
        testID="home-currency-sheet"
      >
        <View style={styles.currencyGrid}>
          {CURRENCY_OPTIONS.map((c) => {
            const active = c.code === data.homeCurrency;
            return (
              <Pressable
                key={c.code}
                accessibilityRole="button"
                onPress={() => {
                  setCurrencyOpen(false);
                  if (!active) onChangeHomeCurrency(c.code);
                }}
                testID={`home-currency-${c.code}`}
                style={[
                  styles.currencyTile,
                  {
                    backgroundColor: active ? colors.primaryContainer : colors.surfaceLow,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[type.titleMd, { color: active ? colors.primary : colors.textMuted, minWidth: 26 }]}>{c.symbol}</Text>
                <View style={styles.flex}>
                  <Text style={[type.titleMd, { color: active ? colors.onPrimaryContainer : colors.text }]}>{c.code}</Text>
                  <Text style={[type.bodySm, { color: active ? colors.onPrimaryContainer : colors.textMuted }]} numberOfLines={1}>
                    {c.label}
                  </Text>
                </View>
                {active ? <Icon name="check-circle" size={20} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>

      <BottomSheet
        visible={trashOpen}
        title="Trash bin"
        subtitle={`${trashed.length} item${trashed.length === 1 ? '' : 's'} ignored`}
        onClose={() => setTrashOpen(false)}
        testID="home-trash-sheet"
      >
        <View style={styles.trashBody}>
          <View style={[styles.infoLine, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}>
            <Icon name="info-outline" size={18} color={colors.textMuted} />
            <Text style={[type.bodySm, styles.flex, { color: colors.textMuted }]}>
              Restore sends an expense back to your Item box queue.
            </Text>
            {trashed.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const ids = trashed.map((c) => c.id);
                  confirmDestructive(data.locale, 'Empty the trash?', 'These payments are deleted from this phone for good.', 'Delete', () => {
                    setHiddenTrashIds((prev) => [...prev, ...ids]);
                    onCaptureDelete(ids);
                    showToast('Trash emptied');
                  });
                }}
                hitSlop={9}
                testID="home-trash-clear-all"
                style={[styles.clearAll, { borderColor: withAlpha(colors.owe, 0.4), backgroundColor: colors.oweContainer }]}
              >
                <Text style={[type.labelLg, { color: colors.owe }]}>Clear all</Text>
              </Pressable>
            ) : null}
          </View>
          {trashed.length === 0 ? (
            <Text style={[type.bodyMd, { color: colors.textMuted, textAlign: 'center' }]} testID="home-trash-empty">
              Trash is empty.
            </Text>
          ) : (
            <ScrollView style={styles.trashList} nestedScrollEnabled>
              {trashed.map((c, idx) => {
                const match = detectCategory(c.merchant);
                const cat = catColors(match, categories);
                return (
                  <View
                    key={c.id}
                    style={[styles.trashRow, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
                    testID={`home-trash-item-${idx}`}
                  >
                    <View style={styles.cardMain}>
                      <CategoryTile match={match} size={48} />
                      <View style={styles.flex}>
                        <Text style={[type.titleMd, { color: colors.text }]} numberOfLines={1}>
                          {c.merchant}
                        </Text>
                        <View style={styles.trashMeta}>
                          <View style={[styles.catPill, { backgroundColor: withAlpha(cat.fill, 0.2) }]}>
                            <Text style={[type.labelSm, { color: cat.onContainer }]}>{match.category.label}</Text>
                          </View>
                          <Text style={[type.bodySm, { color: colors.textMuted }]} numberOfLines={1}>
                            {sourceLabel(c.sourcePackage)}
                          </Text>
                        </View>
                      </View>
                      <View style={[styles.amountChip, { backgroundColor: colors.surfaceHigh, borderColor: colors.border }]}>
                        <Text style={[type.titleMd, { color: colors.text }]}>{money(c.amountMinor, c.currency)}</Text>
                      </View>
                    </View>
                    <View style={styles.actionsRow}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          onCaptureRestore(c.id);
                          showToast('Restored to Item box');
                        }}
                        style={[styles.capBtn, { backgroundColor: colors.primaryFill }]}
                        testID={`home-trash-restore-${idx}`}
                      >
                        <Icon name="restore-from-trash" size={18} color={colors.onPrimary} />
                        <Text style={[type.labelLg, { color: colors.onPrimary }]}>Restore</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setHiddenTrashIds((prev) => [...prev, c.id]);
                          onCaptureDelete([c.id]);
                        }}
                        style={[styles.capBtn, { backgroundColor: colors.error }]}
                        testID={`home-trash-delete-${idx}`}
                      >
                        <Icon name="delete-forever" size={18} color={colors.onError} />
                        <Text style={[type.labelLg, { color: colors.onError }]}>Delete</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </BottomSheet>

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
          const match = suggestion
            ? categoryFromLabel(suggestion.suggestedCategory, cap.merchant)
            : detectCategory(cap.merchant);
          const cat = catColors(match, categories);
          // One-tap splits save at rate 1.0, so a foreign-currency capture goes to the full screen.
          const oneTap =
            cap.currency === data.homeCurrency && cap.merchant !== 'Needs details' && !cap.id.startsWith(SIM_PREFIX);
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
                category: suggestion?.suggestedCategory ?? match.category.label,
                version: 1,
                createdAtMs: Date.now(),
              },
              cap.id
            );
          };
          const Tile = ({ label, icon, onPress, testID }: { label: string; icon: IconName; onPress: () => void; testID: string }) => (
            <Pressable
              accessibilityRole="button"
              onPress={onPress}
              style={[styles.routeTile, { backgroundColor: withAlpha(colors.background, 0.6), borderColor: withAlpha(cat.fill, 0.3) }]}
              testID={testID}
            >
              <Icon name={icon} size={22} color={colors.primary} />
              <Text style={[type.titleMd, { color: colors.text }]} numberOfLines={1}>
                {label}
              </Text>
              <Text style={[type.bodySm, { color: colors.textMuted }]}>Equal</Text>
            </Pressable>
          );
          const topGroups = groups.slice(0, 3);
          return (
            <View style={[styles.routeBody, { backgroundColor: cat.container, borderColor: withAlpha(cat.fill, 0.4) }]}>
              <View style={styles.cardMain}>
                <CategoryTile match={match} size={56} />
                <View style={styles.flex}>
                  <Text style={[type.headlineSm, { color: colors.text }]} numberOfLines={1}>
                    {cap.merchant}
                  </Text>
                  <Text style={[type.bodySm, { color: cat.onContainer }]}>{`${match.category.label} • ${match.sub.label}`}</Text>
                </View>
                <View style={[styles.amountChip, { backgroundColor: withAlpha(colors.background, 0.6), borderColor: withAlpha(cat.fill, 0.3) }]}>
                  <Text style={[type.titleMd, { color: colors.text }]}>{money(cap.amountMinor, cap.currency)}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={() => setSplitTargetCapture(null)}
                  style={[styles.closeBtn, { backgroundColor: withAlpha(colors.background, 0.6) }]}
                  hitSlop={8}
                  testID="home-split-close-btn"
                >
                  <Icon name="close" size={18} color={colors.text} />
                </Pressable>
              </View>
              <View style={[styles.rule, { backgroundColor: withAlpha(cat.fill, 0.3) }]} />

              {oneTap && (groups.length > 0 || data.friends.length > 0) ? (
                <>
                  <View style={styles.routeLabelRow}>
                    <Text style={[type.labelLg, { color: cat.onContainer }]}>One-tap equal split</Text>
                    <Text style={[type.labelLg, { color: colors.textMuted }]}>Most used groups</Text>
                  </View>
                  <View style={styles.routeGrid}>
                    {topGroups.map((g, idx) => (
                      <Tile key={g.id} label={g.name} icon="home" onPress={() => void quickSplit({ groupId: g.id })} testID={`home-route-group-${idx}`} />
                    ))}
                    {data.friends.slice(0, 3 - topGroups.length).map((f, idx) => (
                      <Tile key={f.id} label={f.displayName} icon="person" onPress={() => void quickSplit({ friendId: f.id })} testID={`home-route-friend-${idx}`} />
                    ))}
                  </View>
                </>
              ) : null}

              <Pressable
                accessibilityRole="button"
                testID="home-split-choice-group"
                onPress={() => {
                  setSplitTargetCapture(null);
                  onCaptureShare(cap);
                }}
                style={[styles.customBtn, { backgroundColor: colors.primaryFill }]}
              >
                <Icon name="tune" size={20} color={colors.onPrimary} />
                <Text style={[type.titleMd, { color: colors.onPrimary }]}>Custom Split (Exact / % / Itemized)</Text>
              </Pressable>
              <View style={styles.actionsRow}>
                <Pressable
                  accessibilityRole="button"
                  testID="home-split-choice-personal"
                  onPress={() => {
                    setSplitTargetCapture(null);
                    void decide(cap, 'personal', () => onCapturePersonal(cap));
                  }}
                  style={[styles.capBtn, styles.outlineBtn, { backgroundColor: withAlpha(colors.background, 0.6), borderColor: withAlpha(cat.fill, 0.3) }]}
                >
                  <Text style={[type.labelLg, { color: colors.text }]}>Personal Only</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  testID="home-split-choice-later"
                  onPress={() => setSplitTargetCapture(null)}
                  style={[styles.capBtn, styles.outlineBtn, { backgroundColor: withAlpha(colors.background, 0.6), borderColor: withAlpha(cat.fill, 0.3) }]}
                >
                  <Text style={[type.labelLg, { color: colors.text }]}>Review Later</Text>
                </Pressable>
              </View>
            </View>
          );
        })() : null}
      </BottomSheet>

      <BottomSheet
        visible={quickAddOpen}
        title={t(data.locale, 'quickAddBtn')}
        subtitle="Choose how to log an expense"
        onClose={() => toggleQuickAdd(false)}
        testID="home-quick-add-sheet"
      >
        <View style={styles.quickRow}>
          <Pressable
            accessibilityRole="button"
            testID="quick-add-expense-btn"
            onPress={() => {
              toggleQuickAdd(false);
              onNavigate({ name: 'addExpense' });
            }}
            style={[styles.quickTile, { backgroundColor: colors.primaryContainer, borderColor: withAlpha(colors.primary, 0.4) }]}
          >
            <View style={[styles.quickIcon, { backgroundColor: colors.primaryFill }]}>
              <Icon name="edit-note" size={22} color={colors.onPrimary} />
            </View>
            <View style={styles.flex}>
              <Text style={[type.titleMd, { color: colors.onPrimaryContainer }]}>Add expense</Text>
              <Text style={[type.bodySm, { color: colors.onPrimaryContainer }]}>Manual</Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID="home-receipt-ocr-btn"
            onPress={() => {
              toggleQuickAdd(false);
              onNavigate({ name: 'captureHealth' });
            }}
            style={[styles.quickTile, { backgroundColor: colors.pendingContainer, borderColor: withAlpha(colors.pending, 0.4) }]}
          >
            <View style={[styles.quickIcon, { backgroundColor: colors.pending }]}>
              <Icon name="document-scanner" size={22} color={colors.onPending} />
            </View>
            <View style={styles.flex}>
              <Text style={[type.titleMd, { color: colors.pending }]}>Scan receipt</Text>
              <Text style={[type.bodySm, { color: colors.pending }]}>Camera</Text>
            </View>
          </Pressable>
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screenBg: { flex: 1 },
  flex: { flex: 1 },
  marginX: { marginHorizontal: 20 },
  caption: { paddingHorizontal: 20 },
  container: { paddingBottom: tokens.layout.bottomBarSpace + tokens.spacing.xxl * 2, gap: tokens.spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  brandRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 40, borderRadius: 20, borderWidth: 1, flexShrink: 1, maxWidth: 160 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  heroCard: { marginHorizontal: 20, paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  heroChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16 },
  heroStatus: { alignSelf: 'flex-start' },
  netPanel: { alignSelf: 'flex-start', paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.xs, marginVertical: tokens.spacing.xs, borderRadius: tokens.radius.md, overflow: 'hidden' },
  splitSummaryRow: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  emptyActivity: { textAlign: 'center' },
  splitLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  splitDot: { width: 8, height: 8, borderRadius: 4 },
  syncRow: { marginTop: 4 },
  boxHeader: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20 },
  pillBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1 },
  carousel: { paddingHorizontal: 20 },
  leaving: { opacity: 0 },
  captureCard: { borderRadius: tokens.radius.hero, borderWidth: 1, padding: 16, gap: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sourcePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, flexShrink: 1 },
  catPill: { paddingHorizontal: 12, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  rule: { height: 1 },
  cardMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  amountChip: { paddingHorizontal: 14, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  actionsRow: { flexDirection: 'row', gap: 8 },
  capBtn: { flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  outlineBtn: { borderWidth: 1 },
  activityHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20 },
  activityList: { gap: 12, paddingHorizontal: 20 },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: tokens.radius.card, borderWidth: 1 },
  debugHeaderBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  debugBody: { gap: 12 },
  ctaRow: { flexDirection: 'row' },
  trashInner: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fabWrap: { position: 'absolute', right: tokens.spacing.lg, bottom: tokens.layout.bottomBarSpace + tokens.spacing.xs },
  fab: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', elevation: 12, shadowOpacity: 0.55, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  toast: { position: 'absolute', bottom: tokens.layout.bottomBarSpace + tokens.spacing.xxl * 2, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderWidth: 1 },
  currencyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  currencyTile: { width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 16, borderWidth: 1 },
  trashBody: { gap: 12 },
  trashList: { maxHeight: 380 },
  infoLine: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 16, borderWidth: 1 },
  clearAll: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  trashRow: { padding: 12, borderRadius: 20, borderWidth: 1, gap: 12, marginBottom: 12 },
  trashMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  routeBody: { borderRadius: 24, borderWidth: 1, padding: 12, gap: 12 },
  routeLabelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  routeGrid: { flexDirection: 'row', gap: 8 },
  routeTile: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 12, borderRadius: 16, borderWidth: 1 },
  customBtn: { height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  quickRow: { flexDirection: 'row', gap: 12 },
  quickTile: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 28, borderWidth: 1 },
  quickIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
