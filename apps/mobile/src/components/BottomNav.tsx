import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Home, Settings, UserCheck, Users, Wallet } from 'lucide-react-native';
import { tokens, useTheme } from '@juvaru/ui';
import { t, type AppLocale, type TranslationKey } from '../i18n';
import type { MainTab } from '../types/navigation';

export interface BottomNavProps {
  activeTab: MainTab;
  locale: AppLocale;
  onSelectTab: (tab: MainTab) => void;
}

const TABS: ReadonlyArray<{
  readonly id: MainTab;
  readonly labelKey: TranslationKey;
}> = [
  { id: 'home', labelKey: 'navHome' },
  { id: 'groups', labelKey: 'navGroups' },
  { id: 'friends', labelKey: 'navFriends' },
  { id: 'personal', labelKey: 'navPersonal' },
  { id: 'settings', labelKey: 'navSettings' },
];

export function BottomNav({ activeTab, locale, onSelectTab }: BottomNavProps) {
  const { colors } = useTheme();

  const renderIcon = (id: MainTab, color: string) => {
    switch (id) {
      case 'home':
        return <Home color={color} size={20} />;
      case 'groups':
        return <Users color={color} size={20} />;
      case 'friends':
        return <UserCheck color={color} size={20} />;
      case 'personal':
        return <Wallet color={color} size={20} />;
      case 'settings':
        return <Settings color={color} size={20} />;
    }
  };

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      ]}
      testID="bottom-nav-bar"
    >
      {TABS.map((tabItem) => {
        const selected = activeTab === tabItem.id;
        const fg = selected ? colors.primary : colors.textMuted;
        const label = t(locale, tabItem.labelKey);
        return (
          <Pressable
            key={tabItem.id}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => onSelectTab(tabItem.id)}
            testID={`nav-tab-${tabItem.id}`}
            style={({ pressed }) => [
              styles.tab,
              { opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <View
              style={[
                styles.iconPill,
                { backgroundColor: selected ? colors.primarySoft : 'transparent' },
              ]}
            >
              {renderIcon(tabItem.id, fg)}
            </View>
            <Text
              style={[
                styles.label,
                { color: selected ? colors.primary : colors.textMuted },
                selected && styles.labelSelected,
              ]}
              numberOfLines={1}
            >
              {label}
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
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: tokens.spacing.xs,
    gap: tokens.spacing.xs,
  },
  iconPill: {
    width: 56,
    height: 28,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
  },
  labelSelected: {
    fontWeight: tokens.typography.weights.semibold,
  },
});
