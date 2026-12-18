import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '@divitap/ui';

interface GlowProps {
  id: string;
  color: string;
  opacity: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  ms: number;
}

/** One full-screen light pool that slowly brightens and dims. */
function Glow({ id, color, opacity, cx, cy, rx, ry, ms }: GlowProps) {
  const { reduceMotion } = useTheme();
  const breathe = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, ms, reduceMotion]);

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }]}
    >
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={id} cx={cx} cy={cy} rx={rx} ry={ry} fx={cx} fy={cy}>
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/** Fixed app background: deep night gradient with three slowly breathing light pools (aqua, indigo, amber). */
export function AppBackdrop() {
  const { colors } = useTheme();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="night" x1="0" y1="0" x2="0.3" y2="1">
            <Stop offset="0" stopColor={colors.primaryContainer} stopOpacity={0.6} />
            <Stop offset="0.5" stopColor={colors.background} stopOpacity={1} />
            <Stop offset="1" stopColor={colors.chartSecondary} stopOpacity={0.22} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={colors.background} />
        <Rect x="0" y="0" width="100" height="100" fill="url(#night)" />
      </Svg>
      <Glow id="glow-aqua" color={colors.primary} opacity={0.38} cx={0} cy={0} rx={0.95} ry={0.6} ms={7000} />
      <Glow id="glow-indigo" color={colors.chartSecondary} opacity={0.34} cx={1} cy={1} rx={0.95} ry={0.55} ms={9000} />
      <Glow id="glow-amber" color={colors.pending} opacity={0.16} cx={0} cy={0.62} rx={0.6} ry={0.35} ms={11000} />
    </View>
  );
}
