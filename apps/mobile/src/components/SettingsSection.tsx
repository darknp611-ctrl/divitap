import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, ChevronUp, type LucideIcon } from 'lucide-react-native';
import { Card, GradientSurface, compactText, tokens, useTheme } from '@divitap/ui';

export interface SettingsSectionProps {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  tone?: 'aqua' | 'amber' | 'rose';
  badge?: string;
  /** Omit onToggle for a section that is always open. */
  open: boolean;
  onToggle?: () => void;
  testID: string;
  children: React.ReactNode;
  /**
   * Render as a plain row instead of its own translucent card — used to group several
   * low-stakes sections inside one shared `Card` with dividers, instead of stacking a
   * separate card per row (de-bulk pass, docs/audit/PLAN.md FIX-002).
   */
  bare?: boolean;
}

/** One settings group: coloured icon tile, title, summary and a chevron that opens its content. */
export function SettingsSection({
  title,
  subtitle,
  icon: Icon,
  tone = 'aqua',
  badge,
  open,
  onToggle,
  testID,
  children,
  bare = false,
}: SettingsSectionProps) {
  const { colors } = useTheme();
  const tile =
    tone === 'amber'
      ? [colors.badge, colors.warningFill]
      : tone === 'rose'
      ? [colors.oweStart, colors.oweEnd]
      : [colors.heroMid, colors.heroEnd];
  const Chevron = open ? ChevronUp : ChevronDown;

  const header = (
    <View style={styles.header}>
      <GradientSurface colors={tile} style={styles.iconTile}>
        <Icon color={colors.onHero} size={18} />
      </GradientSurface>
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: colors.primarySoft, borderColor: colors.border }]}>
          <Text {...compactText} style={[styles.badgeText, { color: colors.primary }]} numberOfLines={1}>
            {badge}
          </Text>
        </View>
      ) : null}
      {onToggle ? <Chevron color={colors.textMuted} size={18} /> : null}
    </View>
  );

  const pressableHeader = onToggle ? (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={title}
      onPress={onToggle}
      testID={`${testID}-header`}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      {header}
    </Pressable>
  ) : (
    header
  );
  const body = open ? <View style={styles.body}>{children}</View> : null;

  if (bare) {
    return (
      <View testID={testID} style={styles.bareRow}>
        {pressableHeader}
        {body}
      </View>
    );
  }

  return (
    <Card testID={testID} style={styles.card}>
      {pressableHeader}
      {body}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: tokens.spacing.md - 2,
    paddingHorizontal: tokens.spacing.md - 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm + 4,
    minHeight: 44,
  },
  iconTile: {
    width: 32,
    height: 32,
    borderRadius: tokens.radius.sm - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
  },
  title: {
    fontSize: tokens.typography.sizes.body + 1,
    fontWeight: tokens.typography.weights.bold,
  },
  subtitle: {
    fontSize: tokens.typography.sizes.caption - 1,
    marginTop: 1,
  },
  badge: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 2,
    maxWidth: 96,
  },
  badgeText: {
    fontSize: tokens.typography.sizes.caption - 1,
    fontWeight: tokens.typography.weights.bold,
  },
  body: {
    marginTop: tokens.spacing.md - 2,
    gap: tokens.spacing.sm,
  },
  bareRow: {
    paddingVertical: tokens.spacing.sm,
  },
});
