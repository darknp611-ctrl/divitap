import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { BottomSheet, type, useTheme } from '@divitap/ui';
import { Icon } from '../Icon';
import { CURRENCY_OPTIONS } from '../../utils/money';
import { styles } from './styles';
import { useT } from '../../i18n';

export function CurrencySheet({ visible, current, onPick, onClose }: { visible: boolean; current: string; onPick: (code: string) => void; onClose: () => void }) {
  const tr = useT();
  const { colors } = useTheme();
  return (
    <BottomSheet
      visible={visible}
      title={tr('uiDisplayCurrency')}
      subtitle={tr('uiAppliesToBalancesAndActivity')}
      onClose={onClose}
      testID="home-currency-sheet"
    >
      <View style={styles.currencyGrid}>
        {CURRENCY_OPTIONS.map((c) => {
          const active = c.code === current;
          return (
            <Pressable
              key={c.code}
              accessibilityRole="button"
              onPress={() => {
                onClose();
                if (!active) onPick(c.code);
              }}
              testID={`home-currency-${c.code}`}
              style={[
                styles.currencyTile,
                {
                  backgroundColor: active ? colors.primaryContainer : colors.surfaceLow,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[type.titleMd, { color: active ? colors.primary : colors.textMuted, minWidth: 26 }]}>{c.symbol}</Text>
              <View style={styles.flex}>
                <Text style={[type.titleMd, { color: active ? colors.onPrimaryContainer : colors.text }]}>{c.code}</Text>
                <Text style={[type.bodySm, { color: active ? colors.onPrimaryContainer : colors.textMuted }]} numberOfLines={1}>
                  {c.label}
                </Text>
              </View>
              {active ? <Icon name="check-circle" size={20} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}
