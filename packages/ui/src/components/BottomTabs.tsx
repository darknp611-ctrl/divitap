import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { compactText } from '../theme/typography';
import { useTheme } from '../theme/ThemeProvider';

export interface BottomTabItem {
  id: string;
  label: string;
  icon: (color: string) => React.ReactNode;
  badgeCount?: number;
  testID?: string;
}

export interface BottomTabsProps {
  tabs: ReadonlyArray<BottomTabItem>;
  activeId: string;
  onSelect: (id: string) => void;
  testID?: string;
}

export function BottomTabs({ tabs, activeId, onSelect, testID }: BottomTabsProps) {
  const { colors } = useTheme();

  return (
    <View
      testID={testID}
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      ]}
    >
      {tabs.map((tab) => {
        const selected = tab.id === activeId;
        const fg = selected ? colors.primary : colors.textMuted;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="button"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            onPress={() => onSelect(tab.id)}
            testID={tab.testID ?? `bottom-tab-${tab.id}`}
            style={({ pressed }) => [
              styles.tab,
              {
                backgroundColor: selected ? colors.primarySoft : 'transparent',
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View style={styles.iconWrap}>
              {tab.icon(fg)}
              {tab.badgeCount && tab.badgeCount > 0 ? (
                <View style={[styles.badge, { backgroundColor: colors.accentFill }]}>
                  <Text {...compactText} style={[styles.badgeText, { color: colors.onPrimary }]}>
                    {tab.badgeCount > 99 ? '99+' : tab.badgeCount}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text {...compactText} style={[styles.label, { color: fg }]} numberOfLines={1}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingHorizontal: tokens.spacing.xs,
    paddingVertical: tokens.spacing.xs,
    gap: tokens.spacing.xs,
  },
  tab: {
    flex: 1,
    minHeight: 52,
    borderRadius: tokens.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: tokens.spacing.xs,
    gap: tokens.spacing.xs,
  },
  iconWrap: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
});
