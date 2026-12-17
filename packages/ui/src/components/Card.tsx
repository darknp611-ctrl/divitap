import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface CardProps {
  children: React.ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function Card({ children, testID, style }: CardProps) {
  const { colors } = useTheme();

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          shadowColor: colors.text,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: tokens.radius.xl,
    borderWidth: 1,
    padding: tokens.spacing.md + tokens.spacing.xs,
    shadowOpacity: tokens.elevation.sm.shadowOpacity,
    shadowRadius: tokens.elevation.sm.shadowRadius,
    shadowOffset: { width: 0, height: tokens.elevation.sm.shadowOffsetY },
    elevation: tokens.elevation.sm.elevation,
  },
});
