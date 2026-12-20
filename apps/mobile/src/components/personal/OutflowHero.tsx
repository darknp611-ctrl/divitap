import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, tokens, type, useTheme } from '@divitap/ui';
import { money } from './money';

export interface OutflowHeroProps {
  subtitle: string;
  totalMinor: number;
  currency: string;
  leftLabel: string;
  leftMinor: number;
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
  const { colors } = useTheme();
  const allRouted = p.rightCount === 0;
  const rightTone = p.rightCount !== undefined ? (allRouted ? colors.owed : colors.pending) : colors.owe;
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]} testID="personal-outflow-card">
      <View style={styles.top}>
        <View style={styles.flex}>
          <Text style={[type.labelSm, { color: colors.textMuted }]} testID="personal-outflow-subtitle">{p.subtitle}</Text>
          <Text style={[type.headlineLg, { color: colors.text }]} testID="personal-outflow-total">{money(p.totalMinor, p.currency)}</Text>
        </View>
        {p.broughtForwardMinor !== undefined ? (
          <View style={[styles.chip, { backgroundColor: colors.primaryContainer }]} testID="personal-debt-brought-forward">
            <Text style={[type.monoSm, { color: colors.primary }]}>{`Brought forward: ${money(p.broughtForwardMinor, p.currency)}`}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.bar, { backgroundColor: colors.owe }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: p.barPercent }}>
        <View style={{ width: `${p.barPercent}%`, height: '100%', backgroundColor: colors.owed }} />
      </View>
      <View style={styles.boxes}>
        <View style={[styles.box, { backgroundColor: colors.surface }]} testID="personal-outflow-left">
          <Text style={[type.labelSm, { color: colors.textMuted }]}>{p.leftLabel}</Text>
          <Text style={[type.titleMd, { color: colors.text }]}>{money(p.leftMinor, p.currency)}</Text>
        </View>
        <View style={[styles.box, { backgroundColor: colors.surface, borderColor: rightTone, borderWidth: 1 }]} testID="personal-outflow-right">
          <Text style={[type.labelSm, { color: colors.textMuted }]}>{allRouted ? 'All Routed' : p.rightLabel}</Text>
          <Text style={[type.titleMd, { color: colors.text }]} testID="personal-to-route-count">
            {p.rightCount !== undefined ? (allRouted ? '✓' : String(p.rightCount)) : money(p.rightMinor ?? 0, p.currency)}
          </Text>
        </View>
      </View>
      {p.onSettle && (p.settleMinor ?? 0) > 0 ? (
        <Button label={`Settle Balance (${money(p.settleMinor ?? 0, p.currency)})`} testID="personal-debt-settle-btn" onPress={p.onSettle} />
      ) : null}
      {p.feedback ? (
        <Text style={[type.bodySm, { color: colors.owed }]} testID="personal-debt-feedback">{p.feedback}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: tokens.radius.lg, borderWidth: 1, padding: tokens.spacing.md, gap: tokens.spacing.sm },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: tokens.spacing.sm },
  flex: { flex: 1 },
  chip: { paddingHorizontal: tokens.spacing.sm, paddingVertical: tokens.spacing.xs, borderRadius: tokens.radius.pill },
  bar: { height: tokens.spacing.sm, borderRadius: tokens.radius.pill, overflow: 'hidden' },
  boxes: { flexDirection: 'row', gap: tokens.spacing.sm },
  box: { flex: 1, borderRadius: tokens.radius.md, padding: tokens.spacing.sm, gap: tokens.spacing.xs },
});
