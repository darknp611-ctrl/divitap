import React from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { compactText, type } from '../theme/typography';
import { usePressScale } from './usePressScale';

export interface PillActionProps {
  label: string;
  icon: (color: string) => React.ReactNode;
  onPress: () => void;
  testID?: string;
}

/** The main action in a screen header, such as "+ New" on Groups and "+ Add Friend" on Friends. */
export function PillAction({ label, icon, onPress, testID }: PillActionProps) {
  const { colors } = useTheme();
  const { onPressIn, onPressOut, scaleStyle } = usePressScale();
  return (
    <Animated.View style={scaleStyle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        hitSlop={4}
        testID={testID}
        style={[styles.pill, { backgroundColor: colors.primaryFill, shadowColor: colors.primaryFill }]}
      >
        {icon(colors.onPrimary)}
        <Text {...compactText} style={[type.labelLg, { color: colors.onPrimary }]} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    minHeight: 40,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    borderRadius: tokens.radius.pill,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});
