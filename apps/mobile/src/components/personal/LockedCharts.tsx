import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Button, tokens, type, useTheme } from '@divitap/ui';
import { useT } from '../../i18n';
import { Icon } from '../Icon';

const BLUR = 12;

/** The person's own charts, blurred and out of reach, with the way to Premium on top. */
export function LockedCharts({ children, onUpgrade }: { children: React.ReactNode; onUpgrade: () => void }) {
  const tr = useT();
  const { colors, scheme, glass } = useTheme();
  // React Native only blurs a view on Android 12 and later. Elsewhere the cover is solid, so no amount can be read.
  const blurs = Platform.OS === 'android' && glass === 'blur';
  const tint = Math.round(tokens.effects.glassTintOpacity[scheme] * 255).toString(16).padStart(2, '0');
  return (
    <View testID="personal-charts-locked">
      <View
        style={[styles.content, blurs && { filter: [{ blur: BLUR }] }]}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="personal-charts-blurred"
      >
        {children}
      </View>
      <View style={[styles.cover, { backgroundColor: blurs ? `${colors.surfaceLow.slice(0, 7)}${tint}` : colors.glassFallback }]} testID="personal-charts-cover">
        <Icon name="lock" size={28} color={colors.primary} />
        <Text accessibilityRole="header" style={[type.titleMd, styles.message, { color: colors.text }]}>{tr('personalChartsLocked')}</Text>
        <Button label={tr('chartsUpgrade')} onPress={onUpgrade} testID="personal-charts-upgrade-btn" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: tokens.spacing.md },
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.md,
    padding: tokens.spacing.md,
    borderRadius: tokens.radius.lg,
  },
  message: { textAlign: 'center' },
});
