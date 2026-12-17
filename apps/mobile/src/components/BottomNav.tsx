import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tokens, type, useTheme } from '@divitap/ui';
import { Icon, type IconName } from './Icon';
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

const ICONS: Record<MainTab, IconName> = {
  home: 'home',
  groups: 'groups',
  friends: 'group',
  personal: 'account-balance-wallet',
  settings: 'settings',
};

export function BottomNav({ activeTab, locale, onSelectTab }: BottomNavProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.dock, { backgroundColor: colors.background }]} testID="bottom-nav-bar">
      <View style={[styles.bar, { backgroundColor: colors.glass, borderColor: colors.glassBorder }]}>
        {TABS.map((tabItem) => {
          const selected = activeTab === tabItem.id;
          const fg = selected ? colors.onPrimary : colors.text;
          const label = t(locale, tabItem.labelKey);
          return (
            <Pressable
              key={tabItem.id}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              onPress={() => onSelectTab(tabItem.id)}
              testID={`nav-tab-${tabItem.id}`}
              style={[styles.tab, { backgroundColor: selected ? colors.primary : 'transparent' }]}
            >
              <Icon name={ICONS[tabItem.id]} size={21} color={fg} />
              <Text style={[type.labelSm, { color: fg, opacity: selected ? 1 : 0.85 }]} numberOfLines={1}>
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
  // Mockup: fixed bottom-4, inset 20px, p-1.5, rounded-full, translucent glass, border white/20.
  dock: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 16 },
  bar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    padding: 6,
    gap: 4,
    elevation: 6,
        shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  tab: {
    flex: 1,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 4,
    gap: 2,
  },
});
