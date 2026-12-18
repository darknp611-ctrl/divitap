import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { Sheen } from './Sheen';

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
          // Slightly see-through so the ambient backdrop glows through; brighter top edge reads as raised.
          backgroundColor: `${colors.surfaceLow.slice(0, 7)}d1`,
          borderColor: colors.border,
          borderTopColor: `${colors.text.slice(0, 7)}29`,
        },
        style,
      ]}
    >
      <Sheen radius={tokens.radius.sheet} highlight={0.07} shade={0.1} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: tokens.radius.sheet,
    borderWidth: 1,
    padding: tokens.spacing.md + tokens.spacing.xs,
  },
});
