import React, { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';

let nextId = 0;

/** Soft light-from-above overlay (bright top edge, gentle shade below) that makes a surface read as raised. */
export function Sheen({ radius, highlight = 0.18, shade = 0.18 }: { radius: number; highlight?: number; shade?: number }) {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  const hi = dark ? colors.text : colors.surface;
  const lo = dark ? colors.background : colors.text;
  const id = useRef(`sheen-${nextId++}`).current;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={hi} stopOpacity={dark ? highlight : Math.min(1, highlight * 2)} />
            <Stop offset="0.5" stopColor={hi} stopOpacity={0} />
            <Stop offset="1" stopColor={lo} stopOpacity={dark ? shade : shade * 0.5} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
