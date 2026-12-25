import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Animated, Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { resolveEffectiveExpenses, withinLast24h, type CaptureRecord, type LedgerEntry } from '@divitap/core';
import { Banner, Button, Card, Chip, EmptyState, SkeletonLoader, Toggle, type, useTheme } from '@divitap/ui';
import type { FlightRect } from '../components/CaptureFlight';
import { ProfileBadge } from '../components/ProfileBadge';
import { t, useT } from '../i18n';
import { Icon } from '../components/Icon';
import { categoryFromLabel } from '../data/categories';
import { withAlpha } from '../utils/color';
import { formatMoney } from '../utils/money';
import type { AppDataSnapshot, Route } from '../types/navigation';
import { BalanceHero } from '../components/home/BalanceHero';
import { CurrencySheet } from '../components/home/CurrencySheet';
import { ItemBoxCard } from '../components/home/ItemBoxCard';
import { CategoryTile } from '../components/home/parts';
import { QuickAddSheet } from '../components/home/QuickAddSheet';
import { buildSampleCaptures, buildSampleLedgerEntries, SIM_PREFIX } from '../components/home/samples';
import { SplitSheet } from '../components/home/SplitSheet';
import { styles } from '../components/home/styles';
import { TrashSheet } from '../components/home/TrashSheet';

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
  /** Trash bin "Delete" on one row: can be undone for a few seconds. */
  onCaptureDeleteOne: (captureId: string, onUndo: () => void) => void;
  /** One-tap split from the Route & Split sheet: saves the expense and marks the capture shared. */
  onSaveCaptureExpense: (entry: LedgerEntry, captureId: string) => Promise<void>;
  onChangeHomeCurrency: (currency: string) => void;
  onNavigate: (route: Route) => void;
  onSyncNow: () => void;
  /** Set when the Free plan's monthly captured-payment limit is used up; shows an Upgrade banner. */
  captureLimitMessage?: string;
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
  onCaptureDeleteOne,
  onSaveCaptureExpense,
  onChangeHomeCurrency,
  onNavigate,
  onSyncNow,
  captureLimitMessage,
}: HomeScreenProps) {
  const tr = useT();
  const { colors, reduceMotion } = useTheme();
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
  // Rows deleted from the Trash, hidden at once; the row itself goes when the time to undo is over.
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
                label={tr('uiUpgrade')}
                variant="secondary"
                testID="home-capture-limit-upgrade-btn"
                accessibilityLabel={tr('uiUpgradeToDivitapPremium')}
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
            <BalanceHero data={data} ledger={activeLedger} onSyncNow={onSyncNow} onOpenCurrency={() => setCurrencyOpen(true)} />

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
                accessibilityLabel={tr('uiTrashBin')}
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
                <FlatList
                  horizontal
                  data={activeCaptures}
                  keyExtractor={(item) => item.id}
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={captureCardWidth + gap}
                  decelerationRate="fast"
                  initialNumToRender={3}
                  contentContainerStyle={[styles.carousel, { gap }]}
                  onMomentumScrollEnd={(e) =>
                    setCardIndex(Math.round(e.nativeEvent.contentOffset.x / (captureCardWidth + gap)))
                  }
                  renderItem={({ item, index }) => (
                    <ItemBoxCard
                      item={item}
                      idx={index}
                      data={data}
                      width={captureCardWidth}
                      focused={focusedCaptureId === item.id}
                      leaving={leavingId === item.id}
                      disabled={sampleMode}
                      cardRef={(node) => {
                        if (node) cardRefs.current.set(item.id, node);
                        else cardRefs.current.delete(item.id);
                      }}
                      onPersonal={() => void decide(item, 'personal', () => onCapturePersonal(item))}
                      onSplit={() => void openSplit(item)}
                      onIgnore={() => void decide(item, 'trash', () => onCaptureIgnore(item.id))}
                    />
                  )}
                />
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
                    ? data.groups.find((g) => g.id === entry.groupId)?.name ?? tr('bentoGroup')
                    : entry.friendLinkId
                    ? data.friends.find((f) => f.id === entry.friendLinkId)?.displayName ?? tr('scopeFriend')
                    : tr('scopeDirect');
                  const payerNote = paidByMe > 0 ? tr('uiYouPaid') : tr('uiSplit0', entry.splitType ?? 'equal');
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
                          {`${scope} • ${payerNote}${resolved.isDisputed ? ` • ${tr('uiDisputed')}` : ''}`}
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

      <CurrencySheet visible={currencyOpen} current={data.homeCurrency} onPick={onChangeHomeCurrency} onClose={() => setCurrencyOpen(false)} />
      <TrashSheet
        visible={trashOpen}
        trashed={trashed}
        locale={data.locale}
        onRestore={(id) => {
          onCaptureRestore(id);
          showToast(tr('uiRestoredToItemBox'));
        }}
        onDelete={(id) => {
          setHiddenTrashIds((prev) => [...prev, id]);
          onCaptureDeleteOne(id, () => setHiddenTrashIds((prev) => prev.filter((x) => x !== id)));
        }}
        onClear={(ids) => {
          setHiddenTrashIds((prev) => [...prev, ...ids]);
          onCaptureDelete(ids);
          showToast(tr('uiTrashEmptied'));
        }}
        onClose={() => setTrashOpen(false)}
      />
      <SplitSheet
        capture={splitTargetCapture}
        data={data}
        onSave={onSaveCaptureExpense}
        onCustom={onCaptureShare}
        onPersonal={(cap) => void decide(cap, 'personal', () => onCapturePersonal(cap))}
        onClose={() => setSplitTargetCapture(null)}
      />
      <QuickAddSheet visible={quickAddOpen} locale={data.locale} onNavigate={onNavigate} onClose={() => toggleQuickAdd(false)} />
    </View>
  );
}
