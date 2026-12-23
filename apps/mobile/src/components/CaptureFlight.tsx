import React from 'react';
import { I18nManager, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { CaptureRecord, MerchantRule } from '@divitap/core';
import { suggestForMerchant } from '@divitap/core';
import { FlyOut, flyPath, tabCenterX, tokens, type, useTheme } from '@divitap/ui';
import { categoryFromLabel, detectCategory } from '../data/categories';
import { withAlpha } from '../utils/color';
import { formatMoney } from '../utils/money';
import { BAR_PAD, TAB_GAP, TAB_ORDER } from './BottomNav';
import { Icon } from './Icon';

export type FlightRect = Parameters<typeof flyPath>[0];

export interface Flight {
  readonly capture: CaptureRecord;
  /** Where the card was, inside the app window; null when the split was saved on another screen. */
  readonly from: FlightRect | null;
  readonly target: 'trash' | 'groups' | 'personal';
  readonly onDone: () => void;
}

/** A copy of an Item Box card flying to the bin or to its tab. Drawn over every screen, under no list that could clip it. */
export function CaptureFlight({ flight, rules }: { flight: Flight; rules: readonly MerchantRule[] }) {
  const { colors, categories } = useTheme();
  const { width, height } = useWindowDimensions();
  const { capture, target } = flight;
  const suggestion = suggestForMerchant(capture.merchant, rules);
  const match = suggestion ? categoryFromLabel(suggestion.suggestedCategory, capture.merchant) : detectCategory(capture.merchant);
  const cat = categories[match.category.key];
  const from = flight.from ?? { x: 20, y: height * 0.35, width: width - 40, height: 170 };
  const barBottom = Platform.OS === 'android' ? tokens.spacing.lg + tokens.spacing.md : tokens.spacing.sm;
  const to =
    target === 'trash'
      ? { x: width / 2, y: height - tokens.layout.bottomBarSpace - tokens.spacing.lg }
      : {
          x: tabCenterX(TAB_ORDER.indexOf(target), width, {
            count: TAB_ORDER.length, margin: tokens.spacing.md, pad: BAR_PAD, gap: TAB_GAP, rtl: I18nManager.isRTL,
          }),
          y: height - barBottom - 28,
        };
  return (
    <FlyOut from={from} to={to} showBin={target === 'trash'} onDone={flight.onDone}>
      <View style={[styles.card, { backgroundColor: cat.container, borderColor: withAlpha(cat.fill, 0.4), direction: I18nManager.isRTL ? 'rtl' : 'ltr' }]}>
        <View style={[styles.tile, { backgroundColor: cat.fill }]}>
          <Icon name={match.sub.icon} size={24} color={colors.background} />
        </View>
        <Text style={[type.headlineSm, styles.name, { color: colors.text }]} numberOfLines={2}>
          {capture.merchant}
        </Text>
        <Text style={[type.titleMd, { color: colors.text }]}>{formatMoney(capture.amountMinor, capture.currency)}</Text>
      </View>
    </FlyOut>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: tokens.radius.hero, borderWidth: 1 },
  tile: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1 },
});
