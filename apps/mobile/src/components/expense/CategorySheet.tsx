import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { BottomSheet, compactText, tokens, useTheme } from '@divitap/ui';
import { CATEGORIES } from '../../data/categories';
import { Icon } from '../Icon';
import { withAlpha } from '../../utils/color';
import { styles } from './styles';
import { useT } from '../../i18n';

export function CategorySheet({ visible, onPick, onClose }: { visible: boolean; onPick: (label: string) => void; onClose: () => void }) {
  const tr = useT();
  const { categories } = useTheme();
  return (
    <BottomSheet visible={visible} title={tr('uiSelectCategory')} onClose={onClose} hideDone testID="expense-category-sheet">
      <ScrollView style={{ maxHeight: 420 }}>
        {CATEGORIES.map((c) => {
          const tone = categories[c.key];
          return (
            <View key={c.key} style={{ marginBottom: tokens.spacing.md }}>
              <Text style={[styles.subHead, { color: tone.fill }]}>{c.label}</Text>
              <View style={styles.chipRow}>
                {c.subs.map((sc) => (
                  <Pressable
                    key={sc.key}
                    accessibilityRole="button"
                    accessibilityLabel={sc.label}
                    onPress={() => {
                      onPick(sc.label);
                    }}
                    style={[styles.pill, { backgroundColor: withAlpha(tone.fill, 0.18), borderColor: tone.fill }]}
                    testID={`expense-category-pick-${sc.key}`}
                  >
                    <Icon name={sc.icon} size={16} color={tone.fill} />
                    <Text {...compactText} style={[styles.pillLabel, { color: tone.fill }]}>{sc.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}
