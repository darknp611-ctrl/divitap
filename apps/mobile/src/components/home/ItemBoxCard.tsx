import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { suggestForMerchant, type CaptureRecord } from '@divitap/core';
import { compactText, type, useTheme } from '@divitap/ui';
import { t, useT } from '../../i18n';
import { Icon } from '../Icon';
import { categoryFromLabel, detectCategory } from '../../data/categories';
import { withAlpha } from '../../utils/color';
import { formatMoney } from '../../utils/money';
import type { AppDataSnapshot } from '../../types/navigation';
import { agoLabel, catColors, CategoryTile, sourceLabel } from './parts';
import { styles } from './styles';

/** One captured payment in the Item box, with its three choices. */
export function ItemBoxCard({ item, idx, data, width, focused, leaving, disabled, cardRef, onPersonal, onSplit, onIgnore }: {
  item: CaptureRecord;
  idx: number;
  data: AppDataSnapshot;
  width: number;
  focused: boolean;
  /** Hidden while a copy of it flies to its target. */
  leaving: boolean;
  disabled: boolean;
  cardRef: (node: React.ComponentRef<typeof View> | null) => void;
  onPersonal: () => void;
  onSplit: () => void;
  onIgnore: () => void;
}) {
  const tr = useT();
  const { colors, categories } = useTheme();
  const suggestion = suggestForMerchant(item.merchant, data.merchantRules);
  const match = suggestion
    ? categoryFromLabel(suggestion.suggestedCategory, item.merchant)
    : detectCategory(item.merchant);
  const cat = catColors(match, categories);
    return (
    <View
      ref={cardRef}
      collapsable={false}
      testID={`capture-card-${idx}`}
      style={[
        styles.captureCard,
        {
          width,
          backgroundColor: cat.container,
          borderColor: focused ? colors.primary : withAlpha(cat.fill, 0.4),
        },
        leaving ? styles.leaving : null,
      ]}
    >
      <View style={styles.cardTop}>
        <View style={[styles.sourcePill, { backgroundColor: withAlpha(colors.background, 0.5) }]}>
          <Icon name="notifications-none" size={14} color={cat.onContainer} />
          <Text {...compactText} style={[type.labelSm, { color: cat.onContainer }]} numberOfLines={1}>
            {`${sourceLabel(item.sourcePackage, tr)} • ${agoLabel(item.createdAtMs, tr)}`}
          </Text>
        </View>
        <View style={[styles.catPill, { backgroundColor: withAlpha(cat.fill, 0.2) }]}>
          <Text {...compactText} style={[type.labelSm, { color: cat.onContainer }]} numberOfLines={1}>
            {match.category.label}
          </Text>
        </View>
      </View>
      <View style={[styles.rule, { backgroundColor: withAlpha(cat.fill, 0.3) }]} />
      <View style={styles.cardMain}>
        <CategoryTile match={match} size={48} />
        <View style={styles.flex}>
          <Text style={[type.headlineSm, { color: colors.text }]} numberOfLines={2} testID={`capture-merchant-${idx}`}>
            {item.merchant}
          </Text>
          <Text style={[type.bodySm, { color: cat.onContainer }]} numberOfLines={2} testID={`capture-decision-${idx}`}>{tr('ui01AutoDetected', item.needsDetails ? `${t(data.locale, 'needsDetailsBadge')} • ` : '', match.sub.label)}</Text>
          {suggestion ? (
            <Text {...compactText} style={[type.labelSm, { color: cat.onContainer }]} numberOfLines={1} testID={`capture-suggestion-${idx}`}>
              {`${t(data.locale, 'suggestedLabel')}: ${suggestion.suggestedDecision} • ${suggestion.suggestedCategory}`}
            </Text>
          ) : null}
        </View>
        <View style={[styles.amountChip, { backgroundColor: withAlpha(colors.text, 0.1), borderColor: withAlpha(colors.text, 0.2) }]}>
          <Text style={[type.titleMd, { color: colors.text }]} testID={`capture-amount-${idx}`}>
            {formatMoney(item.amountMinor, item.currency)}
          </Text>
        </View>
      </View>
      <View style={[styles.rule, { backgroundColor: withAlpha(cat.fill, 0.3) }]} />
      <View style={styles.actionsRow}>
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={onPersonal}
          style={[styles.capBtn, { backgroundColor: colors.pending }]}
          testID={`action-personal-${idx}`}
        >
          <Text style={[type.labelLg, { color: colors.onPending }]}>{t(data.locale, 'personalBtn')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={onSplit}
          style={[styles.capBtn, { backgroundColor: colors.primaryFill }]}
          testID={`action-share-${idx}`}
        >
          <Text style={[type.labelLg, { color: colors.onPrimary }]}>{t(data.locale, 'homeSplitBtn')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={onIgnore}
          style={[styles.capBtn, { backgroundColor: colors.error }]}
          testID={`action-ignore-${idx}`}
        >
          <Text style={[type.labelLg, { color: colors.onError }]}>{t(data.locale, 'ignoreBtn')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
