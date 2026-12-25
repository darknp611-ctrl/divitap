import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { compactText, tokens, useTheme } from '@divitap/ui';

export interface PageTitleProps {
  title: string;
  badge?: string;
  right?: React.ReactNode;
  testID?: string;
}

/** Large tab title with an optional count badge, as on the Groups, Friends and Personal tabs. */
export function PageTitle({ title, badge, right, testID }: PageTitleProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.left}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {badge ? (
          <View
            style={[styles.badge, { backgroundColor: colors.primarySoft, borderColor: colors.primaryFill }]}
            testID={testID}
          >
            <Text {...compactText} style={[styles.badgeText, { color: colors.primary }]}>{badge}</Text>
          </View>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm + 2,
    flexShrink: 1,
  },
  title: {
    fontSize: tokens.typography.sizes.display,
    fontWeight: tokens.typography.weights.bold,
    letterSpacing: -0.5,
  },
  badge: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm + 2,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
});
