import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { GlassSurface, compactText, tokens, type, useTheme } from '@divitap/ui';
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
  const { colors, reduceMotion } = useTheme();
  const [barWidth, setBarWidth] = useState(0);
  const slide = useRef(new Animated.Value(0)).current;
  const activeIndex = Math.max(0, TABS.findIndex((x) => x.id === activeTab));
  const tabWidth = barWidth > 0 ? (barWidth - BAR_PAD * 2 - TAB_GAP * (TABS.length - 1)) / TABS.length : 0;

  useEffect(() => {
    if (!tabWidth) return;
    const toValue = activeIndex * (tabWidth + TAB_GAP);
    if (reduceMotion) slide.setValue(toValue);
    else Animated.spring(slide, { toValue, friction: 9, tension: 120, useNativeDriver: true }).start();
  }, [activeIndex, tabWidth, reduceMotion, slide]);

  return (
    <SafeAreaView style={styles.float} pointerEvents="box-none">
    <View style={styles.dock} testID="bottom-nav-bar" pointerEvents="box-none">
      <GlassSurface radius={tokens.radius.pill} style={styles.bar} onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}>
        {tabWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pill,
              { width: tabWidth, backgroundColor: colors.primaryFill, transform: [{ translateX: slide }] },
            ]}
          />
        ) : null}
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
              style={styles.tab}
            >
              <Icon name={ICONS[tabItem.id]} size={21} color={fg} />
              <Text {...compactText} style={[type.labelSm, { color: fg, opacity: selected ? 1 : 0.85, width: '100%', textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </GlassSurface>
    </View>
    </SafeAreaView>
  );
}

export const BAR_PAD = 6;
export const TAB_GAP = 4;
export const TAB_ORDER: readonly MainTab[] = TABS.map((x) => x.id);

const styles = StyleSheet.create({
  // Floats over the page, which scrolls beneath it; screens leave tokens.layout.bottomBarSpace free at the end.
  float: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  dock: { paddingHorizontal: tokens.spacing.md, paddingBottom: Platform.OS === 'android' ? tokens.spacing.lg + tokens.spacing.md : tokens.spacing.sm },
  bar: { flexDirection: 'row', padding: BAR_PAD, gap: TAB_GAP },
  pill: {
    position: 'absolute',
    top: BAR_PAD,
    bottom: BAR_PAD,
    left: BAR_PAD,
    borderRadius: tokens.radius.pill,
  },
  tab: {
    flex: 1,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 2,
    gap: 2,
  },
});
