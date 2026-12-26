import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { compactText, useTheme } from '@divitap/ui';
import type { GroupMode, LocalGroup } from '../../data/localDb';
import { t, type AppLocale } from '../../i18n';
import { plainSymbol } from '../../utils/money';
import { styles } from './styles';

export const GROUP_MODES: ReadonlyArray<{ readonly id: GroupMode; readonly key: 'groupModeStandard' | 'groupModeHousehold' | 'groupModeTrip' }> = [
  { id: 'standard', key: 'groupModeStandard' },
  { id: 'household', key: 'groupModeHousehold' },
  { id: 'trip', key: 'groupModeTrip' },
];

function groupModeLabel(locale: AppLocale, mode: GroupMode): string {
  if (mode === 'household') return t(locale, 'groupModeHousehold');
  if (mode === 'trip') return t(locale, 'groupModeTrip');
  return t(locale, 'groupModeStandard');
}

/** A trip keeps its own currency; every other group uses yours. */
export const groupCurrency = (g: Pick<LocalGroup, 'groupMode' | 'tripCurrency'>, homeCurrency: string) =>
  g.groupMode === 'trip' && g.tripCurrency ? g.tripCurrency : homeCurrency;

export const groupSubtitle = (g: Pick<LocalGroup, 'groupMode' | 'tripCurrency' | 'archivedAt'>, locale: AppLocale) =>
  `${groupModeLabel(locale, g.groupMode)}${g.groupMode === 'trip' && g.tripCurrency ? ` (${plainSymbol(g.tripCurrency)})` : ''}${
    g.archivedAt ? ' • Archived' : ''
  }`;

/** Selectable pill (the shared Chip is 48 tall; these mockups use slimmer ones). */
export function Pill({
  label,
  selected,
  onPress,
  testID,
  grow,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  grow?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      testID={testID}
      style={[
        styles.pill,
        grow && styles.pillGrow,
        selected
          ? { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill }
          : { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
      ]}
    >
      <Text {...compactText} style={[styles.pillText, { color: selected ? colors.onPrimary : colors.text }]} numberOfLines={1} adjustsFontSizeToFit={grow} minimumFontScale={0.75}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Tag({ label, testID }: { label: string; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: colors.primarySoft, borderColor: colors.primaryFill }]} testID={testID}>
      <Text {...compactText} style={[styles.tagText, { color: colors.primaryFill }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
