import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Home, Settings, UserCheck, Users, Wallet } from 'lucide-react-native';
import { tokens, useTheme } from '@divitap/ui';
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
      style={[styles.dock, { backgroundColor: colors.background }]}
      testID="bottom-nav-bar"
    >
      <View
        style={[
          styles.bar,
          { backgroundColor: colors.surface, borderColor: colors.border, shadowColor: colors.primaryFill },
        ]}
      >
      {TABS.map((tabItem) => {
        const selected = activeTab === tabItem.id;
        const fg = selected ? colors.onPrimary : colors.textMuted;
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
              {
                backgroundColor: selected ? colors.primaryFill : 'transparent',
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            {renderIcon(tabItem.id, fg)}
            <Text
              style={[
                styles.label,
                {
                  color: fg,
                  fontWeight: selected
                    ? tokens.typography.weights.bold
                    : tokens.typography.weights.medium,
                },
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    paddingHorizontal: tokens.spacing.md - 2,
    paddingTop: tokens.spacing.xs,
    paddingBottom: tokens.spacing.sm + 2,
  },
  bar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    padding: 6,
    gap: tokens.spacing.xs,
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: tokens.spacing.sm,
    gap: 2,
  },
  label: {
    fontSize: tokens.typography.sizes.caption - 1,
  },
});
