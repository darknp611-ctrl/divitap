import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
  const { colors } = useTheme();

  return (
    <View testID={testID} style={styles.container}>
      {icon ? (
        <View style={styles.icon}>{icon}</View>
      ) : (
        <View style={styles.shapeStage}>
          <GradientSurface
            colors={[colors.heroStart, colors.heroMid, colors.heroEnd]}
            style={styles.outerRing}
          >
            <Sparkles color={colors.onTile} size={26} />
          </GradientSurface>
          <View style={[styles.orbitDot, { backgroundColor: colors.badge, borderColor: colors.surface }]} />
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
  shapeStage: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: tokens.spacing.md,
  },
  outerRing: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitDot: {
    position: 'absolute',
    top: 4,
    right: 6,
    width: 12,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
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
