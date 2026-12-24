import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { AvatarImage } from './AvatarImage';

export interface AvatarProps {
  name: string;
  size?: number;
  toneIndex?: number;
  /** `preset:<n>` or a photo's data address; the initials when missing. */
  picture?: string | null;
  testID?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function hashName(name: string): number {
  let acc = 0;
  for (let i = 0; i < name.length; i += 1) {
    acc = (acc * 31 + name.charCodeAt(i)) % 997;
  }
  return acc;
}

export function Avatar({ name, size = 40, toneIndex, picture, testID }: AvatarProps) {
  const { colors } = useTheme();
  const paletteSlots = [
    { bg: colors.primarySoft, fg: colors.primary, border: colors.primary },
    { bg: colors.secondarySoft, fg: colors.secondary, border: colors.secondary },
    { bg: colors.warningSoft, fg: colors.warning, border: colors.warning },
    { bg: colors.accentSoft, fg: colors.accent, border: colors.accent },
    { bg: colors.positiveSoft, fg: colors.positive, border: colors.positive },
  ];
  const slot = paletteSlots[(toneIndex ?? hashName(name)) % paletteSlots.length];

  // The ring belongs to the initials; a picture fills the whole circle.
  const initials = (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: slot.bg,
          borderColor: slot.border,
        },
      ]}
    >
      <Text style={[styles.initials, { color: slot.fg }]}>{getInitials(name)}</Text>
    </View>
  );
  return (
    <View testID={testID} accessibilityLabel={name}>
      <AvatarImage picture={picture} size={size} fallback={initials} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
});
