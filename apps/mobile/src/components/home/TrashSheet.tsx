import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { type CaptureRecord } from '@divitap/core';
import { BottomSheet, type, useTheme } from '@divitap/ui';
import { confirmDestructive } from '../../utils/confirm';
import { Icon } from '../Icon';
import { detectCategory } from '../../data/categories';
import { withAlpha } from '../../utils/color';
import { formatMoney } from '../../utils/money';
import { catColors, CategoryTile, sourceLabel } from './parts';
import type { AppLocale } from '../../i18n';
import { styles } from './styles';

/** Ignored payments: put one back, or delete it from the phone. */
export function TrashSheet({ visible, trashed, locale, onRestore, onDelete, onClear, onClose }: {
  visible: boolean;
  trashed: readonly CaptureRecord[];
  locale: AppLocale;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onClear: (ids: string[]) => void;
  onClose: () => void;
}) {
  const { colors, categories } = useTheme();
  return (
    <BottomSheet
      visible={visible}
      title="Trash bin"
      subtitle={`${trashed.length} item${trashed.length === 1 ? '' : 's'} ignored`}
      onClose={onClose}
      testID="home-trash-sheet"
    >
      <View style={styles.trashBody}>
        <View style={[styles.infoLine, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}>
          <Icon name="info-outline" size={18} color={colors.textMuted} />
          <Text style={[type.bodySm, styles.flex, { color: colors.textMuted }]}>
            Restore sends an expense back to your Item box queue.
          </Text>
          {trashed.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const ids = trashed.map((c) => c.id);
                confirmDestructive(locale, 'Empty the trash?', 'These payments are deleted from this phone for good.', 'Delete', () => {
                  onClear(ids);
                });
              }}
              hitSlop={9}
              testID="home-trash-clear-all"
              style={[styles.clearAll, { borderColor: withAlpha(colors.owe, 0.4), backgroundColor: colors.oweContainer }]}
            >
              <Text style={[type.labelLg, { color: colors.owe }]}>Clear all</Text>
            </Pressable>
          ) : null}
        </View>
        {trashed.length === 0 ? (
          <Text style={[type.bodyMd, { color: colors.textMuted, textAlign: 'center' }]} testID="home-trash-empty">
            Trash is empty.
          </Text>
        ) : (
          <ScrollView style={styles.trashList} nestedScrollEnabled>
            {trashed.map((c, idx) => {
              const match = detectCategory(c.merchant);
              const cat = catColors(match, categories);
              return (
                <View
                  key={c.id}
                  style={[styles.trashRow, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
                  testID={`home-trash-item-${idx}`}
                >
                  <View style={styles.cardMain}>
                    <CategoryTile match={match} size={48} />
                    <View style={styles.flex}>
                      <Text style={[type.titleMd, { color: colors.text }]} numberOfLines={1}>
                        {c.merchant}
                      </Text>
                      <View style={styles.trashMeta}>
                        <View style={[styles.catPill, { backgroundColor: withAlpha(cat.fill, 0.2) }]}>
                          <Text style={[type.labelSm, { color: cat.onContainer }]}>{match.category.label}</Text>
                        </View>
                        <Text style={[type.bodySm, { color: colors.textMuted }]} numberOfLines={1}>
                          {sourceLabel(c.sourcePackage)}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.amountChip, { backgroundColor: colors.surfaceHigh, borderColor: colors.border }]}>
                      <Text style={[type.titleMd, { color: colors.text }]}>{formatMoney(c.amountMinor, c.currency)}</Text>
                    </View>
                  </View>
                  <View style={styles.actionsRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        onRestore(c.id);
                      }}
                      style={[styles.capBtn, { backgroundColor: colors.primaryFill }]}
                      testID={`home-trash-restore-${idx}`}
                    >
                      <Icon name="restore-from-trash" size={18} color={colors.onPrimary} />
                      <Text style={[type.labelLg, { color: colors.onPrimary }]}>Restore</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        onDelete(c.id);
                      }}
                      style={[styles.capBtn, { backgroundColor: colors.error }]}
                      testID={`home-trash-delete-${idx}`}
                    >
                      <Icon name="delete-forever" size={18} color={colors.onError} />
                      <Text style={[type.labelLg, { color: colors.onError }]}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>
    </BottomSheet>
  );
}
