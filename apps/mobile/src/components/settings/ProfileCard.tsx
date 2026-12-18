import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { tokens, type, useTheme } from '@divitap/ui';
import { HeroCard } from '../HeroCard';
import { ProfileBadge } from '../ProfileBadge';
import { withAlpha } from '../../utils/color';

export interface ProfileCardProps {
  name: string;
  /** Email when signed in, otherwise null. */
  email: string | null;
  captureOn: boolean;
  pendingOutbox: number;
  stats: ReadonlyArray<{ label: string; value: number }>;
}

/** Top of Settings: who this device belongs to, whether it syncs, and what it holds. */
export function ProfileCard({ name, email, captureOn, pendingOutbox, stats }: ProfileCardProps) {
  const { colors } = useTheme();
  const chip = (text: string, id?: string) => (
    <View style={[styles.chip, { backgroundColor: withAlpha(colors.onPrimary, 0.14) }]} testID={id}>
      <Text style={[type.labelSm, { color: colors.onPrimary }]}>{text}</Text>
    </View>
  );
  return (
    <HeroCard style={styles.card} testID="settings-profile-card">
      <View style={styles.top}>
        <ProfileBadge name={name} live={captureOn} />
        <View style={styles.who}>
          <Text style={[type.headlineLg, { color: colors.onPrimary }]} numberOfLines={1} testID="settings-profile-name">
            {name}
          </Text>
          <Text style={[type.bodySm, { color: colors.onPrimary, opacity: 0.8 }]} numberOfLines={1}>
            {email ?? 'Local-first: your data stays on this device'}
          </Text>
        </View>
      </View>
      <View style={styles.chips}>
        {chip(email ? 'Cloud sync on' : 'Local only', 'settings-profile-sync-chip')}
        {chip(captureOn ? 'Capture on' : 'Capture off')}
        {pendingOutbox > 0 ? chip(`${pendingOutbox} waiting to sync`) : null}
      </View>
      <View style={styles.stats}>
        {stats.map((s) => (
          <View key={s.label} style={[styles.stat, { backgroundColor: withAlpha(colors.onPrimary, 0.1) }]}>
            <Text style={[type.headlineLg, { color: colors.onPrimary }]}>{s.value}</Text>
            <Text style={[type.labelSm, { color: colors.onPrimary, opacity: 0.8 }]}>{s.label}</Text>
          </View>
        ))}
      </View>
    </HeroCard>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.md },
  who: { flex: 1, minWidth: 0, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
  chip: { paddingHorizontal: 12, height: 28, borderRadius: 14, justifyContent: 'center' },
  stats: { flexDirection: 'row', gap: tokens.spacing.sm },
  stat: { flex: 1, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
});
