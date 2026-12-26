import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { backdropPose, shouldAnimateBackdrop, tokens, useTheme } from '@divitap/ui';

/** How far a glow wanders, as a fraction of the screen. */
const DRIFT = 0.12;

const nativeValue = () => new Animated.Value(0, { useNativeDriver: true });

function Glow({ id, color, opacity, cx, cy, x, y }: { id: string; color: string; opacity: number; cx: number; cy: number; x: Animated.Value; y: Animated.Value }) {
  const { width, height } = useWindowDimensions();
  const shift = (v: Animated.Value, size: number) => v.interpolate({ inputRange: [-1, 1], outputRange: [-size * DRIFT, size * DRIFT] });
  return (
    <Animated.View
      renderToHardwareTextureAndroid
      style={[StyleSheet.absoluteFill, { transform: [{ translateX: shift(x, width) }, { translateY: shift(y, height) }, { scale: 1.4 }] }]}
    >
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={id} cx={cx} cy={cy} rx={0.8} ry={0.5} fx={cx} fy={cy}>
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/**
 * Live background: a calm gradient with two slowly drifting glows. One timer moves both at
 * `motion.backdropFps`, because native-driven loops always run at the screen's full refresh rate.
 */
export function AppBackdrop() {
  const { colors, scheme, reduceMotion, lowPower } = useTheme();
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  // Native values: a step goes straight to the views instead of through a React update.
  const pose = useRef({ ax: nativeValue(), ay: nativeValue(), bx: nativeValue(), by: nativeValue() }).current;
  const elapsed = useRef(0);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const animate = shouldAnimateBackdrop({ reduceMotion, lowPower, appActive });
  useEffect(() => {
    if (!animate) return;
    const step = 1000 / tokens.motion.backdropFps;
    const timer = setInterval(() => {
      elapsed.current += step;
      const next = backdropPose(elapsed.current);
      pose.ax.setValue(next.ax);
      pose.ay.setValue(next.ay);
      pose.bx.setValue(next.bx);
      pose.by.setValue(next.by);
    }, step);
    return () => clearInterval(timer);
  }, [animate, pose]);

  const glow = tokens.effects.glowOpacity[scheme];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="backdrop" x1="0" y1="0" x2="0.3" y2="1">
            <Stop offset="0" stopColor={colors.backdropStart} />
            <Stop offset="1" stopColor={colors.backdropEnd} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#backdrop)" />
      </Svg>
      <Glow id="glow-a" color={colors.glowA} opacity={glow} cx={0.15} cy={0.1} x={pose.ax} y={pose.ay} />
      <Glow id="glow-b" color={colors.glowB} opacity={glow} cx={0.9} cy={0.85} x={pose.bx} y={pose.by} />
    </View>
  );
}
