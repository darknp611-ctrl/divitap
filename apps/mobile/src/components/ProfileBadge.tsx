import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { AvatarImage, GradientSurface, tokens, type, useTheme } from '@divitap/ui';
import { withAlpha } from '../utils/color';

/** Signed-in person's avatar: gradient disc, light ring, initial, and a softly pulsing status dot. */
export function ProfileBadge({ name, live, picture }: { name: string; live: boolean; picture?: string | null }) {
  const { colors, reduceMotion } = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;
  const initial = (name.trim()[0] ?? 'D').toUpperCase();

  useEffect(() => {
    if (reduceMotion || !live) return;
    // Three beats, then rest: an endless loop redraws the screen at its full refresh rate.
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
      { iterations: 3 }
    );
    loop.start();
    return () => loop.stop();
  }, [live, pulse, reduceMotion]);

  return (
    <View style={styles.wrap}>
      <View style={[styles.ring, { borderColor: withAlpha(colors.primary, 0.55), shadowColor: colors.primary }]}>
        <GradientSurface colors={[colors.heroEnd, colors.heroStart]} style={styles.disc}>
          <AvatarImage picture={picture} size={44} fallback={<Text style={[type.headlineMd, { color: colors.onHero }]}>{initial}</Text>} />
        </GradientSurface>
      </View>
      <Animated.View
        style={[
          styles.dot,
          {
            backgroundColor: live ? colors.owed : colors.textMuted,
            borderColor: colors.background,
            shadowColor: colors.owed,
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 52, height: 52 },
  ring: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    padding: 2,
    elevation: 8,
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  disc: { flex: 1, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  dot: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 14,
    height: 14,
    borderRadius: tokens.radius.pill,
    borderWidth: 2,
    shadowOpacity: 0.8,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
});
