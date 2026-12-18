import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { tokens, useTheme } from '@divitap/ui';
import { withAlpha } from '../utils/color';

const TILT_DEG = 7;
let nextId = 0;

/**
 * Raised hero surface: light from the top left, deeper colour at the bottom right, a one-off sheen on mount,
 * and a 3D tilt that follows the finger. Children keep working (taps pass through).
 */
export function HeroCard({
  children,
  style,
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors, scheme, reduceMotion } = useTheme();
  const dark = scheme === 'dark';
  const hi = dark ? colors.text : colors.surface;
  const lo = dark ? colors.background : colors.text;
  const gradId = useRef(`hero-grad-${nextId++}`).current;
  const tiltX = useRef(new Animated.Value(0)).current;
  const tiltY = useRef(new Animated.Value(0)).current;
  const sheen = useRef(new Animated.Value(0)).current;
  const size = useRef({ w: 1, h: 1 });

  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(sheen, { toValue: 1, duration: 1400, delay: 350, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
  }, [reduceMotion, sheen]);

  const tiltTo = (x: number, y: number) => {
    if (reduceMotion) return;
    const nx = (x / size.current.w - 0.5) * 2;
    const ny = (y / size.current.h - 0.5) * 2;
    Animated.spring(tiltY, { toValue: nx * TILT_DEG, friction: 7, tension: 120, useNativeDriver: true }).start();
    Animated.spring(tiltX, { toValue: -ny * TILT_DEG, friction: 7, tension: 120, useNativeDriver: true }).start();
  };
  const release = () => {
    Animated.spring(tiltY, { toValue: 0, friction: 6, tension: 90, useNativeDriver: true }).start();
    Animated.spring(tiltX, { toValue: 0, friction: 6, tension: 90, useNativeDriver: true }).start();
  };

  return (
    <Animated.View
      testID={testID}
      onLayout={(e) => {
        size.current = { w: e.nativeEvent.layout.width || 1, h: e.nativeEvent.layout.height || 1 };
      }}
      onTouchStart={(e) => tiltTo(e.nativeEvent.locationX, e.nativeEvent.locationY)}
      onTouchMove={(e) => tiltTo(e.nativeEvent.locationX, e.nativeEvent.locationY)}
      onTouchEnd={release}
      onTouchCancel={release}
      style={[
        styles.card,
        { backgroundColor: colors.primaryFill, shadowColor: colors.primary },
        style,
        {
          transform: [
            { perspective: 900 },
            { rotateX: tiltX.interpolate({ inputRange: [-TILT_DEG, TILT_DEG], outputRange: [`-${TILT_DEG}deg`, `${TILT_DEG}deg`] }) },
            { rotateY: tiltY.interpolate({ inputRange: [-TILT_DEG, TILT_DEG], outputRange: [`-${TILT_DEG}deg`, `${TILT_DEG}deg`] }) },
          ],
        },
      ]}
    >
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100" pointerEvents="none">
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={hi} stopOpacity={dark ? 0.28 : 0.4} />
            <Stop offset="0.45" stopColor={hi} stopOpacity={0} />
            <Stop offset="1" stopColor={lo} stopOpacity={dark ? 0.42 : 0.3} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.sheen,
          {
            backgroundColor: withAlpha(hi, 0.22),
            opacity: sheen.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 1, 1, 0] }),
            transform: [{ translateX: sheen.interpolate({ inputRange: [0, 1], outputRange: [-160, 520] }) }, { rotate: '18deg' }],
          },
        ]}
      />
      <View style={[styles.edge, { borderColor: withAlpha(hi, 0.18) }]} pointerEvents="none" />
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: tokens.radius.hero,
    overflow: 'hidden',
    elevation: 14,
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 14 },
  },
  sheen: { position: 'absolute', top: -40, bottom: -40, width: 70 },
  edge: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: tokens.radius.hero, borderWidth: 1 },
});
