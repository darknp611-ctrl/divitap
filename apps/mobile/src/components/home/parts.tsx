import React from 'react';
import { View } from 'react-native';
import { useTheme } from '@divitap/ui';
import { Icon } from '../Icon';
import { type Translate } from '../../i18n';
import { type CategoryMatch } from '../../data/categories';

export function sourceLabel(pkg: string, tr: Translate): string {
  if (pkg.includes('walletnfcrel')) return 'Google Wallet';
  if (pkg.includes('spay')) return 'Samsung Wallet';
  return tr('sourceBankAlert');
}

export function agoLabel(ms: number, tr: Translate): string {
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 1) return tr('agoNow');
  if (min < 60) return tr('agoMinutes', min);
  const h = Math.floor(min / 60);
  return h < 24 ? tr('agoHours', h) : tr('agoDays', Math.floor(h / 24));
}

/** Colours for a category from the design tokens, for the active theme. */
export function catColors(match: CategoryMatch, categories: ReturnType<typeof useTheme>['categories']) {
  return categories[match.category.key];
}

export function CategoryTile({ match, size = 40 }: { match: CategoryMatch; size?: number }) {
  const { colors, categories } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: catColors(match, categories).fill,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={match.sub.icon} size={Math.round(size * 0.5)} color={colors.background} />
    </View>
  );
}
