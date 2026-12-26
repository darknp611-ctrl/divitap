import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { tokens, useTheme } from '@divitap/ui';

export interface AdSlotProps {
  /** Pass `showAdSlot(tier, usage)` from core. False renders nothing. */
  visible: boolean;
  testID?: string;
}

/** Placeholder box where an ad would go. No ad SDK, no network. */
export function AdSlot({ visible, testID = 'ad-slot' }: AdSlotProps) {
  return visible ? <AdBox testID={testID} /> : null;
}

function AdBox({ testID }: { testID: string }) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel="Ad space"
      style={[styles.box, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
    >
      <Text style={[styles.label, { color: colors.textMuted }]}>Ad space</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: tokens.spacing.xxl * 2,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
  },
});
