import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tokens, type, useTheme } from '@divitap/ui';
import { HeroCard } from '../HeroCard';
import { withAlpha } from '../../utils/color';
import { personalMoney as money } from '../../utils/money';
import { useT } from '../../i18n';

export interface OutflowHeroProps {
  subtitle: string;
  totalMinor: number;
  currency: string;
  leftLabel: string;
  leftMinor: number;
  /** A third box between the two. */
  midLabel?: string;
  midMinor?: number;
  rightLabel: string;
  /** Shown instead of an amount (To Route count). */
  rightCount?: number;
  rightMinor?: number;
  broughtForwardMinor?: number;
  /** Debt view: filled share of the bar in whole percent. */
  barPercent: number;
  settleMinor?: number;
  onSettle?: () => void;
  feedback?: string | null;
}

export function OutflowHero(p: OutflowHeroProps) {
  const tr = useT();
  const { colors } = useTheme();
  const allRouted = p.rightCount === 0;
  const rightTone = p.rightCount !== undefined ? (allRouted ? colors.owed : colors.pending) : colors.owe;
  return (
    <HeroCard style={styles.card} testID="personal-outflow-card">
      <View style={styles.top}>
        <View style={styles.flex}>
          <Text style={[type.labelSm, { color: withAlpha(colors.onPrimary, 0.75) }]} testID="personal-outflow-subtitle">{p.subtitle}</Text>
          <Text style={[type.headlineLg, { color: colors.onPrimary }]} testID="personal-outflow-total">{money(p.totalMinor, p.currency)}</Text>
        </View>
        {p.broughtForwardMinor !== undefined ? (
          <View style={[styles.chip, { backgroundColor: withAlpha(colors.onPrimary, 0.12) }]} testID="personal-debt-brought-forward">
            <Text style={[type.monoSm, { color: colors.onPrimary }]}>{tr('uiBroughtForward0', money(p.broughtForwardMinor, p.currency))}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.bar, { backgroundColor: withAlpha(colors.onPrimary, 0.2) }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: p.barPercent }}>
        <View style={{ width: `${p.barPercent}%`, height: '100%', backgroundColor: colors.owed }} />
      </View>
      <View style={styles.boxes}>
        <View style={[styles.box, { backgroundColor: withAlpha(colors.onPrimary, 0.12) }]} testID="personal-outflow-left">
          <Text style={[type.labelSm, { color: withAlpha(colors.onPrimary, 0.75) }]}>{p.leftLabel}</Text>
          <Text style={[type.titleMd, { color: colors.onPrimary }]} numberOfLines={1} adjustsFontSizeToFit>{money(p.leftMinor, p.currency)}</Text>
        </View>
        {p.midLabel ? (
          <View style={[styles.box, { backgroundColor: withAlpha(colors.onPrimary, 0.12) }]} testID="personal-outflow-mid">
            <Text style={[type.labelSm, { color: withAlpha(colors.onPrimary, 0.75) }]}>{p.midLabel}</Text>
            <Text style={[type.titleMd, { color: colors.onPrimary }]} numberOfLines={1} adjustsFontSizeToFit>{money(p.midMinor ?? 0, p.currency)}</Text>
          </View>
        ) : null}
        <View style={[styles.box, { backgroundColor: withAlpha(colors.onPrimary, 0.12), borderColor: rightTone, borderWidth: 2 }]} testID="personal-outflow-right">
          <Text style={[type.labelSm, { color: withAlpha(colors.onPrimary, 0.75) }]}>{allRouted ? tr('uiAllRoutedV2') : p.rightLabel}</Text>
          <Text style={[type.titleMd, { color: colors.onPrimary }]} testID="personal-to-route-count">
            {p.rightCount !== undefined ? (allRouted ? '✓' : String(p.rightCount)) : money(p.rightMinor ?? 0, p.currency)}
          </Text>
        </View>
      </View>
      {p.onSettle && (p.settleMinor ?? 0) > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('uiSettleBalance0', money(p.settleMinor ?? 0, p.currency))}
          onPress={p.onSettle}
          testID="personal-debt-settle-btn"
          style={[styles.settle, { backgroundColor: colors.onPrimary }]}
        >
          <Text style={[type.labelLg, { color: colors.primaryFill }]}>{tr('uiSettleBalance0', money(p.settleMinor ?? 0, p.currency))}</Text>
        </Pressable>
      ) : null}
      {p.feedback ? (
        <Text style={[type.bodySm, { color: colors.onPrimary }]} testID="personal-debt-feedback">{p.feedback}</Text>
      ) : null}
    </HeroCard>
  );
}

const styles = StyleSheet.create({
  card: { padding: tokens.spacing.md, gap: tokens.spacing.sm },
  settle: { alignItems: 'center', justifyContent: 'center', height: 44, borderRadius: tokens.radius.pill },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: tokens.spacing.sm },
  flex: { flex: 1 },
  chip: { paddingHorizontal: tokens.spacing.sm, paddingVertical: tokens.spacing.xs, borderRadius: tokens.radius.pill },
  bar: { height: tokens.spacing.sm, borderRadius: tokens.radius.pill, overflow: 'hidden' },
  boxes: { flexDirection: 'row', gap: tokens.spacing.sm },
  box: { flex: 1, borderRadius: tokens.radius.md, padding: tokens.spacing.sm, gap: tokens.spacing.xs },
});
