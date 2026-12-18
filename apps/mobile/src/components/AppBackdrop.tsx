import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '@divitap/ui';

/** Fixed app background: deep base with two soft light pools (aqua top left, indigo bottom right). */
export function AppBackdrop() {
  const { colors } = useTheme();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id="pool-a" cx="0" cy="0" rx="0.95" ry="0.7" fx="0" fy="0">
            <Stop offset="0" stopColor={colors.primary} stopOpacity={0.22} />
            <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="pool-b" cx="1" cy="1" rx="0.9" ry="0.6" fx="1" fy="1">
            <Stop offset="0" stopColor={colors.chartSecondary} stopOpacity={0.2} />
            <Stop offset="1" stopColor={colors.chartSecondary} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={colors.background} />
        <Rect x="0" y="0" width="100" height="100" fill="url(#pool-a)" />
        <Rect x="0" y="0" width="100" height="100" fill="url(#pool-b)" />
      </Svg>
    </View>
  );
}
