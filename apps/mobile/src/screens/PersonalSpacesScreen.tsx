import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import {
  canRouteTo,
  debtBalance,
  monthFlows,
  personalRuleFor,
  routeCapture,
  spendingReport,
  suggestCategory,
  type DebtPaymentInput,
  type PersonalEntryKind,
  type PersonalRecurring,
  type RecurrenceFrequency,
  type SpaceKind,
  localDay,
} from '@divitap/core';
import { Amount, Card, ListItem, compactText, tokens, type, useTheme } from '@divitap/ui';
import type { PendingPaymentRecord, PersonalEntryRecord } from '../data/localDb';
import { t, useT } from '../i18n';
import { Icon } from '../components/Icon';
import { categoryShares } from '../utils/categoryShares';
import { CaptureRoutingCard, type RoutableItem } from '../components/personal/CaptureRoutingCard';
import { OutflowHero } from '../components/personal/OutflowHero';
import { BudgetsSheet, type BudgetActions } from '../components/personal/BudgetsSheet';
import { EditEntrySheet } from '../components/personal/EditEntrySheet';
import { LockedCharts } from '../components/personal/LockedCharts';
import { ProfilePills } from '../components/personal/ProfilePills';
import { QuickCaptureCard } from '../components/personal/QuickCaptureCard';
import { repeatName } from '../components/personal/RepeatPicker';
import { SettleSheet } from '../components/personal/SettleSheet';
import { SpendingReportSheet } from '../components/personal/SpendingReportSheet';
import { FlowTiles } from '../components/charts/charts';
import { confirmDestructive } from '../utils/confirm';
import { plainMoney, plainSymbol, personalMoney as money } from '../utils/money';
import { categoryTone } from '../utils/personalView';
import { useBackToClose } from '../utils/useBackToClose';
import type { AppDataSnapshot } from '../types/navigation';
import {
  createUuidV4,
  currentMonthKey,
} from '../utils/formatting';

export interface PersonalSpacesScreenProps {
  data: AppDataSnapshot;
  onAddPersonalEntry: (entry: PersonalEntryRecord) => Promise<void>;
  onCreateSpace: (name: string, currency: string, kind: SpaceKind) => Promise<void>;
  onRouteCapture: (captureId: string, spaceId: string, entry: PersonalEntryRecord, repeat?: RecurrenceFrequency | null) => Promise<void>;
  onEditEntry: (entry: PersonalEntryRecord, repeat: RecurrenceFrequency | null, rule: PersonalRecurring | null) => Promise<void>;
  onDeleteSpace: (spaceId: string) => Promise<void>;
  onCapturePayment: (payment: PendingPaymentRecord) => Promise<void>;
  onRoutePending: (pendingId: string, spaceId: string, entry: PersonalEntryRecord) => Promise<void>;
  /** Null: All Profiles. */
  onOpenInsights: (spaceId: string | null) => void;
  budgetActions: BudgetActions;
  chartsLocked: boolean;
  onUpgrade: () => void;
}

export function PersonalSpacesScreen({
  data,
  onAddPersonalEntry,
  onCreateSpace,
  onRouteCapture,
  onEditEntry,
  onDeleteSpace,
  onCapturePayment,
  onRoutePending,
  onOpenInsights,
  budgetActions,
  chartsLocked,
  onUpgrade,
}: PersonalSpacesScreenProps) {
  const tr = useT();
  const { colors, categories } = useTheme();
  // null = All Profiles.
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(() => data.personalSpaces[0]?.id ?? null);
  const activeSpace = data.personalSpaces.find((s) => s.id === selectedSpaceId) ?? null;
  const [monthMenuOpen, setMonthMenuOpen] = useState(false);
  useBackToClose(monthMenuOpen, setMonthMenuOpen);
  const [headBottom, setHeadBottom] = useState(0);
  const [settleOpen, setSettleOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [budgetsOpen, setBudgetsOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalEntryRecord | null>(null);
  const [debtFeedback, setDebtFeedback] = useState<string | null>(null);

  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const stepMonth = (delta: number) => {
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonthKey(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const spaceCurrency = activeSpace?.currency ?? data.homeCurrency;
  // All Profiles adds up routed, non-debt profiles in the home currency (as the mockup does).
  const scopeIds = useMemo(
    () =>
      new Set(
        (activeSpace ? [activeSpace] : data.personalSpaces.filter((sp) => sp.kind !== 'debt' && sp.currency === data.homeCurrency)).map(
          (sp) => sp.id
        )
      ),
    [activeSpace, data.homeCurrency, data.personalSpaces]
  );
  const scopeEntries = useMemo(() => data.personalEntries.filter((e) => scopeIds.has(e.spaceId)), [data.personalEntries, scopeIds]);
  const spaceEntries = useMemo(() => scopeEntries.filter((e) => e.monthKey === monthKey), [monthKey, scopeEntries]);
  const report = useMemo(() => spendingReport(scopeEntries, monthKey, spaceCurrency), [monthKey, scopeEntries, spaceCurrency]);
  const flow = useMemo(() => monthFlows(scopeEntries, [monthKey], spaceCurrency)[0], [monthKey, scopeEntries, spaceCurrency]);
  const profileName = activeSpace?.name ?? tr('uiAllProfiles');
  const monthOptions = useMemo(() => {
    const [y, m] = currentMonthKey().split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(y, m - 1 + 1 - i, 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    });
  }, []);

  const isDebt = activeSpace?.kind === 'debt';
  const debt = useMemo(
    () => (isDebt && activeSpace ? debtBalance(data.personalEntries.filter((e) => e.spaceId === activeSpace.id), monthKey, spaceCurrency) : null),
    [activeSpace, data.personalEntries, isDebt, monthKey, spaceCurrency]
  );
  const routableItems = useMemo<RoutableItem[]>(() => {
    const done = new Set(data.routedCaptureIds);
    const key = (ms: number) => localDay(ms).slice(0, 7);
    return [
      ...data.pendingPayments.map((p) => ({ id: p.id, source: 'manual' as const, merchant: p.merchant, amountMinor: p.amountMinor, currency: p.currency, category: p.category, kind: p.kind, dateLabel: localDay(p.createdAtMs), createdAtMs: p.createdAtMs, monthKey: p.monthKey })),
      ...data.captures
        .filter((c) => c.decision === 'PERSONAL' && !done.has(c.id))
        .map((c) => ({ id: c.id, source: 'capture' as const, merchant: c.merchant, amountMinor: c.amountMinor, currency: c.currency, category: suggestCategory(c.merchant), dateLabel: localDay(c.createdAtMs), createdAtMs: c.createdAtMs, monthKey: key(c.createdAtMs) })),
    ].filter((i) => i.monthKey === monthKey);
  }, [data.captures, data.pendingPayments, data.routedCaptureIds, monthKey]);
  const spaceName = (id: string) => data.personalSpaces.find((sp) => sp.id === id)?.name ?? tr('uiUnassigned');
  const recent = useMemo(
    () =>
      data.personalEntries
        .filter((e) => (activeSpace ? e.spaceId === activeSpace.id : true) && e.monthKey === monthKey && !e.isMonthClosing)
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [activeSpace, data.personalEntries, monthKey]
  );
  const handlePay = async (payment: DebtPaymentInput) => {
    if (!activeSpace || !debt) return;
    const full = payment.amountMinor === debt.closingMinor;
    await onAddPersonalEntry({
      id: createUuidV4(),
      idempotencyKey: createUuidV4(),
      spaceId: activeSpace.id,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      category: payment.category,
      merchant: `Settlement — ${activeSpace.name}`,
      monthKey,
      isReimbursable: false,
      reimbursementStatus: 'none',
      isMonthClosing: false,
      createdAtMs: Date.now(),
      kind: payment.kind,
      paidFrom: payment.paidFrom,
    });
    setDebtFeedback(tr('ui01From2', full ? tr('uiSettledFullBalance') : tr('uiPartialSettlement'), money(payment.amountMinor, payment.currency), payment.paidFrom));
  };
  const handleRoute = async (item: RoutableItem, spaceId: string) => {
    const entry = {
      ...routeCapture(
        { id: item.id, amountMinor: item.amountMinor, currency: item.currency, merchant: item.merchant, createdAtMs: item.createdAtMs, profileId: null, category: item.category, kind: item.kind },
        spaceId
      ),
      monthKey: item.monthKey,
    };
    if (item.source === 'manual') await onRoutePending(item.id, spaceId, entry);
    else await onRouteCapture(item.id, spaceId, entry);
  };
  const handleCapturePayment = async (p: { amountMinor: number; merchant: string; category: string; kind: PersonalEntryKind; repeat: RecurrenceFrequency | null }) => {
    const id = createUuidV4();
    const createdAtMs = Date.now();
    if (activeSpace && canRouteTo(activeSpace, { currency: spaceCurrency, kind: p.kind })) {
      await onRouteCapture(id, activeSpace.id, {
        ...routeCapture({ id, ...p, currency: spaceCurrency, createdAtMs, profileId: null }, activeSpace.id),
        monthKey,
      }, p.repeat);
      return;
    }
    await onCapturePayment({
      id,
      amountMinor: p.amountMinor,
      currency: spaceCurrency,
      merchant: p.merchant,
      category: p.category,
      kind: p.kind,
      monthKey,
      createdAtMs,
    });
  };
  const debtProgress = useMemo(() => {
    if (!debt) return null;
    const paid = debt.paymentsMinor;
    const left = Math.max(0, debt.closingMinor);
    const total = paid + left;
    const paidPct = total > 0 ? Math.round((paid * 100) / total) : 0;
    return [
      ...(paid > 0 ? [{ category: tr('uiPaidThisMonth'), amountMinor: paid, percent: paidPct }] : []),
      ...(left > 0 ? [{ category: tr('uiOutstandingBalance'), amountMinor: left, percent: 100 - paidPct }] : []),
    ];
  }, [debt, tr]);
  const shares = useMemo(
    () => debtProgress ?? categoryShares(spaceEntries.filter((e) => e.kind !== 'income')),
    [debtProgress, spaceEntries]
  );
  const shareColor = (name: string): string =>
    name === tr('uiPaidThisMonth') ? colors.owed : name === tr('uiOutstandingBalance') ? colors.owe : name.startsWith('Other (')
      ? colors.textMuted
      : categoryTone(name, categories, { mint: colors.mint, indigo: colors.chartSecondary, coral: colors.owe });
  const legendRows = useMemo(() => {
    if (shares.length <= 6) return shares;
    const top = shares.slice(0, 5);
    const rest = shares.slice(5);
    return [
      ...top,
      {
        category: tr('uiOther0', rest.length),
        amountMinor: rest.reduce((a, r) => a + r.amountMinor, 0),
        percent: rest.reduce((a, r) => a + r.percent, 0),
      },
    ];
  }, [shares, tr]);
  const C = 2 * Math.PI * 78;
  let offset = 0;
  const arcs = shares.map((sh) => {
    const len = (sh.percent / 100) * C;
    const arc = { name: sh.category, dash: Math.max(len - 4, 1), offset: -offset, color: shareColor(sh.category) };
    offset += len;
    return arc;
  });

  // A debt profile shows its pay-off here, not where the money went, so that stays open.
  const locked = chartsLocked && !isDebt;
  const charts = (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={tr('uiOpenDetailedChartReport')} onPress={() => setReportOpen(true)} testID="personal-chart-open-btn">
      <View style={styles.donutWrap} testID="personal-donut">
        <Svg width={208} height={208} viewBox="0 0 200 200" accessibilityLabel={tr('uiSpendingByCategory0', shares.map((x) => `${x.category} ${x.percent}%`).join(', ') || tr('uiNoneYet'))}>
          <Circle cx={100} cy={100} r={78} fill="none" stroke={colors.surfaceHigh} strokeWidth={20} />
          {arcs.map((a) => (
            <Circle
              key={a.name}
              cx={100}
              cy={100}
              r={78}
              fill="none"
              stroke={a.color}
              strokeWidth={20}
              strokeDasharray={`${a.dash} ${C}`}
              strokeDashoffset={a.offset}
              rotation={-90}
              originX={100}
              originY={100}
            />
          ))}
        </Svg>
        <View style={styles.donutCenter} pointerEvents="none" testID="personal-combined-total-row">
          <Amount
            amountMinor={debt ? Math.max(0, debt.closingMinor) : report.totalMinor}
            currency={spaceCurrency}
            symbol={plainSymbol(spaceCurrency)}
            size="subtitle"
            testID="personal-combined-total-amount"
          />
          <Text style={[type.labelSm, styles.donutLabel, { color: colors.textMuted }]}>{debt ? tr('uiOutstanding') : tr('uiTotal')}</Text>
        </View>
      </View>
      </Pressable>
      {!debt && flow.earnedMinor > 0 ? <FlowTiles flow={flow} money={(minor) => plainMoney(minor, spaceCurrency)} locale={data.locale} testID="personal-flow" /> : null}
      {legendRows.length > 0 ? (
        <View style={[styles.legend, { borderTopColor: colors.border }]}>
          {legendRows.map((sh, idx) => (
            <View key={sh.category} style={styles.legendRow} testID={`personal-legend-${idx}`}>
              <View style={styles.legendName}>
                <View style={[styles.dot, { backgroundColor: shareColor(sh.category) }]} />
                <Text style={[type.bodySm, { color: colors.text }]}>{sh.category}</Text>
              </View>
              <View style={styles.legendName}>
                <Amount amountMinor={sh.amountMinor} currency={spaceCurrency} symbol={plainSymbol(spaceCurrency)} size="body" />
                <Text style={[type.monoSm, { color: colors.textMuted }]}>{`${sh.percent}%`}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => setReportOpen(true)}
        style={[styles.reportsBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        testID="personal-chart-report-btn"
      >
        <Icon name="open-in-full" size={18} color={colors.primary} />
        <Text style={[type.labelLg, { color: colors.text }]}>{tr('uiTapChartForDetailedReport')}</Text>
      </Pressable>
    </>
  );

  return (
    <ScrollView contentContainerStyle={styles.container} testID="personal-spaces-screen">
      <View style={styles.headRow} onLayout={(e) => setHeadBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[type.headlineLg, { color: colors.text }]}>{t(data.locale, 'navPersonal')}</Text>
          <Text style={[type.bodySm, { color: colors.textMuted }]} numberOfLines={1}>{tr('uiSpendingSharedCosts')}</Text>
        </View>
        <View
          style={[styles.monthPill, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
          testID="personal-month-badge"
        >
          <Pressable accessibilityRole="button" accessibilityLabel={tr('uiPreviousMonth')} onPress={() => stepMonth(-1)} testID="personal-month-prev-btn" hitSlop={8}>
            <Icon name="chevron-left" size={18} color={colors.primary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr('uiChooseMonth')}
            accessibilityState={{ expanded: monthMenuOpen }}
            onPress={() => setMonthMenuOpen((v) => !v)}
            style={styles.monthLabel}
            testID="personal-month-picker-btn"
          >
            <Text {...compactText} style={[type.monoSm, { color: colors.text }]}>{monthKey}</Text>
            <Icon name="expand-more" size={16} color={colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('uiNextMonth')} onPress={() => stepMonth(1)} testID="personal-month-next-btn" hitSlop={8}>
            <Icon name="chevron-right" size={18} color={colors.primary} />
          </Pressable>
        </View>
      </View>

      <ProfilePills
        spaces={data.personalSpaces}
        selectedId={activeSpace?.id ?? null}
        onSelect={(id) => {
          setSelectedSpaceId(id);
          setDebtFeedback(null);
        }}
        onCreate={(name, kind) => onCreateSpace(name, data.homeCurrency, kind)}
      />

      {debt ? (
        <OutflowHero
          subtitle={tr('uiDebtAccountOutstanding0', monthKey)}
          totalMinor={Math.max(0, debt.closingMinor)}
          currency={spaceCurrency}
          leftLabel={tr('uiPaidThisMonth')}
          leftMinor={debt.paymentsMinor}
          rightLabel={tr('uiNewCharges')}
          rightMinor={debt.chargesMinor}
          broughtForwardMinor={Math.max(0, debt.broughtForwardMinor)}
          barPercent={debt.broughtForwardMinor + debt.chargesMinor > 0 ? Math.max(0, Math.min(100, Math.round((debt.paymentsMinor * 100) / (debt.broughtForwardMinor + debt.chargesMinor)))) : 100}
          settleMinor={debt.closingMinor}
          onSettle={() => setSettleOpen(true)}
          feedback={debtFeedback}
        />
      ) : (
        <OutflowHero
          subtitle={flow.earnedMinor > 0 ? `${t(data.locale, flow.netMinor < 0 ? 'flowOver' : 'flowLeft')} · ${profileName} · ${monthKey}` : tr('uiTrueMonthlyOutflow01', profileName, monthKey)}
          totalMinor={flow.earnedMinor > 0 ? flow.netMinor : flow.spentMinor}
          currency={spaceCurrency}
          leftLabel={flow.earnedMinor > 0 ? t(data.locale, 'flowEarned') : tr('uiTotalSpent')}
          leftMinor={flow.earnedMinor > 0 ? flow.earnedMinor : flow.spentMinor}
          midLabel={flow.earnedMinor > 0 ? t(data.locale, 'flowSpent') : undefined}
          midMinor={flow.spentMinor}
          rightLabel={tr('uiToRoute')}
          rightCount={routableItems.length}
          barPercent={flow.earnedMinor > 0 ? Math.max(0, Math.min(100, Math.round((flow.netMinor * 100) / flow.earnedMinor))) : 100}
        />
      )}

      <QuickCaptureCard currency={spaceCurrency} profile={activeSpace} locale={data.locale} onCapture={handleCapturePayment} />

      <View
        style={[styles.hero, { backgroundColor: `${colors.surfaceLow.slice(0, 7)}d1`, borderColor: colors.border }]}
        testID="personal-monthly-summary-card"
      >
        <View style={styles.headRow}>
          <Text style={[type.labelLg, { color: colors.textMuted }]} testID="personal-chart-title">{debt ? tr('uiDebtProgress0', monthKey) : tr('uiWhereItWent0', monthKey)}</Text>
          <View style={[styles.tagPill, { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}>
            <Text {...compactText} style={[type.monoSm, { color: colors.primary }]}>{debt ? tr('uiDebtProgress') : tr('ui0Categories', shares.length)}</Text>
          </View>
        </View>
        {locked ? <LockedCharts onUpgrade={onUpgrade}>{charts}</LockedCharts> : charts}
        <Pressable
          accessibilityRole="button"
          onPress={() => onOpenInsights(activeSpace?.id ?? null)}
          style={[styles.reportsBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          testID="personal-open-insights-btn"
        >
          <Icon name="bar-chart" size={18} color={colors.primary} />
          <Text style={[type.labelLg, { color: colors.text }]}>{t(data.locale, 'openInsightsBtn')}</Text>
        </Pressable>
        {activeSpace && !isDebt ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setBudgetsOpen(true)}
            style={[styles.reportsBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            testID="personal-open-budgets-btn"
          >
            <Icon name="savings" size={18} color={colors.primary} />
            <Text style={[type.labelLg, { color: colors.text }]}>{t(data.locale, 'budgetTitle')}</Text>
          </Pressable>
        ) : null}
      </View>

      {activeSpace ? null : <CaptureRoutingCard items={routableItems} spaces={data.personalSpaces} onConfirm={handleRoute} />}

      <Card testID="personal-recent-card">
        <View style={styles.headRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.sectionTitle, { color: colors.text }]} testID="personal-recent-title">{tr('uiRecentActivities0', profileName)}</Text>
            <Text style={[type.bodySm, { color: colors.textMuted }]}>{tr('uiLatestEntriesForThisProfile')}</Text>
          </View>
          <Text style={[type.labelSm, { color: colors.primary }]} testID="personal-recent-count">{tr('ui0Entries', recent.length)}</Text>
        </View>
        {recent.length === 0 ? (
          <Text style={[type.bodyMd, { color: colors.textMuted }]}>{tr('uiNoActivityForThisProfileYet')}</Text>
        ) : (
          recent.slice(0, 10).map((item, idx) => {
            const isPayment = item.category === 'Debt payment';
            const rule = personalRuleFor(item, data.personalRecurring);
            const inDebt = data.personalSpaces.find((sp) => sp.id === item.spaceId)?.kind === 'debt';
            return (
              <ListItem
                key={item.id}
                title={item.merchant}
                subtitle={`${localDay(item.createdAtMs)} · ${item.category} · ${spaceName(item.spaceId)}${isPayment ? tr('uiPaidFrom0', item.paidFrom ?? tr('uiOther')) : inDebt ? ` · ${tr('uiDebtCharge')}` : ''}${rule ? ` · ↻ ${repeatName(rule.frequency, data.locale)}` : ''}`}
                onPress={() => setEditing(item)}
                testID={`personal-recent-item-${idx}`}
                right={
                  <Amount
                    amountMinor={item.amountMinor}
                    currency={item.currency}
                    symbol={plainSymbol(item.currency)}
                    direction={item.kind === 'income' ? 'owed' : 'owe'}
                    color={item.kind === 'income' ? undefined : colors.text}
                    label={inDebt ? (item.kind === 'income' ? tr('chartsPaid') : tr('repCharged')) : item.kind === 'income' ? tr('flowEarned') : tr('flowSpent')}
                  />
                }
              />
            );
          })
        )}
      </Card>

      {activeSpace ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            confirmDestructive(
              data.locale,
              t(data.locale, 'profileDeleteAsk').replace('{name}', () => activeSpace.name),
              t(data.locale, 'profileDeleteBody'),
              t(data.locale, 'profileDelete'),
              () => {
                setSelectedSpaceId(data.personalSpaces.find((sp) => sp.id !== activeSpace.id)?.id ?? null);
                void onDeleteSpace(activeSpace.id).catch(() => undefined);
              }
            )
          }
          style={[styles.reportsBtn, { borderColor: colors.negative }]}
          testID="personal-delete-profile-btn"
        >
          <Icon name="delete" size={18} color={colors.negative} />
          <Text style={[type.labelLg, { color: colors.negative }]}>{t(data.locale, 'profileDelete')}</Text>
        </Pressable>
      ) : null}

      {budgetsOpen && activeSpace && !isDebt ? (
        <BudgetsSheet key={activeSpace.id} data={data} space={activeSpace} monthKey={monthKey} onClose={() => setBudgetsOpen(false)} {...budgetActions} />
      ) : null}
      {editing ? (
        <EditEntrySheet
          key={editing.id}
          entry={editing}
          rule={personalRuleFor(editing, data.personalRecurring) ?? null}
          locale={data.locale}
          onSave={onEditEntry}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {debt ? (
        <SettleSheet visible={settleOpen} balance={debt} monthKey={monthKey} locale={data.locale} onClose={() => setSettleOpen(false)} onPay={handlePay} />
      ) : null}
      <SpendingReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        monthKey={monthKey}
        profileLabel={profileName}
        currency={spaceCurrency}
        report={report}
        flow={flow}
        debt={debt}
        colorFor={shareColor}
      />
      {monthMenuOpen ? (
        <>
        <Pressable accessibilityLabel={tr('uiClose')} onPress={() => setMonthMenuOpen(false)} style={[StyleSheet.absoluteFill, styles.menuBack]} testID="personal-month-menu-close" />
        <View style={[styles.monthMenu, { top: headBottom + tokens.spacing.xs,  backgroundColor: colors.surfaceLow, borderColor: colors.border }]} testID="personal-month-menu">
          {monthOptions.map((m) => (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={m}
              onPress={() => {
                setMonthKey(m);
                setMonthMenuOpen(false);
              }}
              style={[styles.monthOption, m === monthKey && { backgroundColor: colors.primaryContainer }]}
              testID={`personal-month-option-${m}`}
            >
              <Text style={[type.monoSm, { color: m === monthKey ? colors.primary : colors.text }]}>{m}</Text>
            </Pressable>
          ))}
        </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacing.sm },
  monthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: 6,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  monthLabel: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs },
  monthMenu: { borderWidth: 1, borderRadius: tokens.radius.md, padding: tokens.spacing.xs, position: 'absolute', right: tokens.spacing.lg, zIndex: 2, elevation: 8 },
  menuBack: { zIndex: 1 },
  monthOption: { paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.sm, borderRadius: tokens.radius.sm },
  hero: { borderRadius: tokens.radius.hero, borderWidth: 1, padding: tokens.spacing.md, gap: tokens.spacing.md },
  tagPill: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: tokens.radius.pill, borderWidth: 1 },
  donutWrap: { alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  donutLabel: { textAlign: 'center', maxWidth: 110 },
  donutCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center', paddingHorizontal: tokens.spacing.md },
  legend: { gap: tokens.spacing.xs, paddingTop: tokens.spacing.sm, borderTopWidth: 1 },
  legendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legendName: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  reportsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    paddingVertical: tokens.spacing.md,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
  },
  container: {
    padding: tokens.spacing.lg,
    paddingBottom: tokens.layout.bottomBarSpace,
    gap: tokens.spacing.md,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.sm,
  },
});
