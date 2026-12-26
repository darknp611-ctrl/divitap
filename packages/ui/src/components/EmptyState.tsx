import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { GradientSurface } from './GradientSurface';

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  testID?: string;
}

export function EmptyState({ title, description, icon, action, testID }: EmptyStateProps) {
  const { colors, reduceMotion } = useTheme();
  const spin = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) return;
    // Both stop after about 9 seconds: an endless loop redraws the screen at its full refresh rate.
    const orbit = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }), { iterations: 1 });
    const breath = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
      { iterations: 2 }
    );
    orbit.start();
    breath.start();
    return () => {
      orbit.stop();
      breath.stop();
    };
  }, [breathe, reduceMotion, spin]);

  return (
    <View testID={testID} style={styles.container}>
      {icon ? (
        <View style={styles.icon}>{icon}</View>
      ) : (
        <View style={styles.shapeStage}>
          <Animated.View
            style={[
              styles.halo,
              {
                backgroundColor: colors.primaryFill,
                opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.1, 0.22] }),
                transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.08] }) }],
              },
            ]}
          />
          <View style={[styles.ring, { borderColor: colors.primary }]} />
          <Animated.View
            style={[styles.orbit, { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}
          >
            <View style={[styles.orbitDot, { backgroundColor: colors.badge, borderColor: colors.surface, shadowColor: colors.badge }]} />
          </Animated.View>
          <GradientSurface
            colors={[colors.heroStart, colors.heroMid, colors.heroEnd]}
            style={[styles.outerRing, { shadowColor: colors.primary }]}
          >
            <Sparkles color={colors.onTile} size={26} />
          </GradientSurface>
        </View>
      )}
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.description, { color: colors.textMuted }]}>{description}</Text>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spacing.lg,
  },
  icon: {
    marginBottom: tokens.spacing.md,
  },
  halo: { position: 'absolute', width: 112, height: 112, borderRadius: 56 },
  ring: { position: 'absolute', width: 92, height: 92, borderRadius: 46, borderWidth: 1, opacity: 0.35 },
  orbit: { position: 'absolute', width: 92, height: 92, alignItems: 'center' },
  shapeStage: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: tokens.spacing.md,
  },
  outerRing: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 32,
    elevation: 10,
    shadowOpacity: 0.6,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    marginTop: -6,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  title: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.semibold,
    textAlign: 'center',
    marginBottom: tokens.spacing.xs,
  },
  description: {
    fontSize: tokens.typography.sizes.body,
    textAlign: 'center',
  },
  action: {
    marginTop: tokens.spacing.md,
  },
});
