import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { tokens, type, useTheme } from '@divitap/ui';
import { Icon, type IconName } from './Icon';
import { withAlpha } from '../utils/color';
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
  const { colors, scheme, reduceMotion } = useTheme();
  const dark = scheme === 'dark';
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
    <View style={styles.dock} testID="bottom-nav-bar">
      <View
        style={[styles.bar, { borderColor: dark ? withAlpha(colors.text, 0.2) : colors.glassBorder, shadowColor: colors.primary }]}
        onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
      >
        <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100" pointerEvents="none">
          <Defs>
            <LinearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={dark ? colors.text : colors.surface} stopOpacity={dark ? 0.2 : 0.7} />
              <Stop offset="0.5" stopColor={dark ? colors.text : colors.surface} stopOpacity={dark ? 0.07 : 0.25} />
              <Stop offset="1" stopColor={dark ? colors.text : colors.surface} stopOpacity={dark ? 0.12 : 0.4} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill={colors.surface} fillOpacity={dark ? 0.78 : 0.62} />
          <Rect x="0" y="0" width="100" height="100" fill="url(#glass)" />
        </Svg>
        {tabWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pill,
              { width: tabWidth, backgroundColor: colors.primaryFill, shadowColor: colors.primary, transform: [{ translateX: slide }] },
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
              <Text style={[type.labelSm, { color: fg, opacity: selected ? 1 : 0.85, width: '100%', textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const BAR_PAD = 6;
const TAB_GAP = 4;

const styles = StyleSheet.create({
  dock: { paddingHorizontal: 10, paddingTop: 4, paddingBottom: 16 },
  bar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    padding: BAR_PAD,
    gap: TAB_GAP,
    overflow: 'hidden',
    elevation: 10,
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  pill: {
    position: 'absolute',
    top: BAR_PAD,
    bottom: BAR_PAD,
    left: BAR_PAD,
    borderRadius: tokens.radius.pill,
    elevation: 4,
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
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
