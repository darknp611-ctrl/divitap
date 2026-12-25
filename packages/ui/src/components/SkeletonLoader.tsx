import React from 'react';
import { useUiText } from '../theme/uiText';
import { StyleSheet, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface SkeletonLoaderProps {
  lines?: number;
  height?: number;
  testID?: string;
}

export function SkeletonLoader({
  lines = 3,
  height = 18,
  testID,
}: SkeletonLoaderProps) {
  const { colors } = useTheme();
  const words = useUiText();

  return (
    <View testID={testID} accessibilityLabel={words.loading} style={styles.wrap}>
      {Array.from({ length: lines }).map((_, idx) => (
        <View
          key={idx}
          style={[
            styles.bar,
            {
              height,
              width: idx === lines - 1 && lines > 1 ? '72%' : '100%',
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: tokens.spacing.sm,
  },
  bar: {
    borderRadius: tokens.radius.sm,
    borderWidth: 1,
  },
});
