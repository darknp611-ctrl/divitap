import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { splitEqual, suggestForMerchant, type CaptureRecord, type LedgerEntry } from '@divitap/core';
import { BottomSheet, type, useTheme } from '@divitap/ui';
import { Icon, type IconName } from '../Icon';
import { categoryFromLabel, detectCategory } from '../../data/categories';
import { withAlpha } from '../../utils/color';
import { createUuidV4 } from '../../utils/formatting';
import { formatMoney } from '../../utils/money';
import type { AppDataSnapshot } from '../../types/navigation';
import { catColors, CategoryTile } from './parts';
import { SIM_PREFIX } from './samples';
import { styles } from './styles';
import { useT } from '../../i18n';

/** Where a captured payment goes: an equal split in one tap, the full split screen, or Personal. */
export function SplitSheet({ capture, data, onSave, onCustom, onPersonal, onClose }: {
  capture: CaptureRecord | null;
  data: AppDataSnapshot;
  onSave: (entry: LedgerEntry, captureId: string) => Promise<void>;
  onCustom: (capture: CaptureRecord) => void;
  onPersonal: (capture: CaptureRecord) => void;
  onClose: () => void;
}) {
  const tr = useT();
  const { colors, categories } = useTheme();
  return (
    <BottomSheet
      visible={capture !== null}
      title={tr('uiRouteSplitExpense')}
      onClose={onClose}
      hideDone
      testID="home-split-choice-sheet"
    >
      {capture ? (() => {
        const cap = capture;
        const suggestion = suggestForMerchant(cap.merchant, data.merchantRules);
        const match = suggestion
          ? categoryFromLabel(suggestion.suggestedCategory, cap.merchant)
          : detectCategory(cap.merchant);
        const cat = catColors(match, categories);
        // One-tap splits save at rate 1.0, so a foreign-currency capture goes to the full screen.
        const oneTap =
          cap.currency === data.homeCurrency && cap.merchant !== 'Needs details' && !cap.id.startsWith(SIM_PREFIX);
        const groups = data.groups.filter((g) => !g.archivedAt);
        const quickSplit = async (target: { groupId?: string; friendId?: string }) => {
          const ids = [data.currentUserId];
          if (target.groupId) {
            for (const m of data.groupMembers.filter((gm) => gm.groupId === target.groupId)) {
              const pid = m.userId ?? m.id;
              if (!ids.includes(pid)) ids.push(pid);
            }
          } else if (target.friendId) {
            ids.push(target.friendId);
          }
          onClose();
          await onSave(
            {
              id: createUuidV4(),
              idempotencyKey: createUuidV4(),
              kind: 'EXPENSE',
              targetEntryId: null,
              groupId: target.groupId ?? null,
              friendLinkId: target.friendId ?? null,
              createdBy: data.currentUserId,
              amountMinor: cap.amountMinor,
              currency: cap.currency,
              exchangeRateMicros: 1_000_000,
              baseCurrency: data.homeCurrency,
              splitType: 'equal',
              payers: [{ participantId: data.currentUserId, paidMinor: cap.amountMinor }],
              splits: splitEqual(cap.amountMinor, ids),
              description: cap.merchant,
              category: suggestion?.suggestedCategory ?? match.category.label,
              version: 1,
              createdAtMs: Date.now(),
            },
            cap.id
          );
        };
        const Tile = ({ label, icon, onPress, testID }: { label: string; icon: IconName; onPress: () => void; testID: string }) => (
          <Pressable
            accessibilityRole="button"
            onPress={onPress}
            style={[styles.routeTile, { backgroundColor: withAlpha(colors.background, 0.6), borderColor: withAlpha(cat.fill, 0.3) }]}
            testID={testID}
          >
            <Icon name={icon} size={22} color={colors.primary} />
            <Text style={[type.titleMd, { color: colors.text }]} numberOfLines={1}>
              {label}
            </Text>
            <Text style={[type.bodySm, { color: colors.textMuted }]}>{tr('uiEqual')}</Text>
          </Pressable>
        );
        const topGroups = groups.slice(0, 3);
        return (
          <View style={[styles.routeBody, { backgroundColor: cat.container, borderColor: withAlpha(cat.fill, 0.4) }]}>
            <View style={styles.cardMain}>
              <CategoryTile match={match} size={56} />
              <View style={styles.flex}>
                <Text style={[type.headlineSm, { color: colors.text }]} numberOfLines={1}>
                  {cap.merchant}
                </Text>
                <Text style={[type.bodySm, { color: cat.onContainer }]}>{`${match.category.label} • ${match.sub.label}`}</Text>
              </View>
              <View style={[styles.amountChip, { backgroundColor: withAlpha(colors.background, 0.6), borderColor: withAlpha(cat.fill, 0.3) }]}>
                <Text style={[type.titleMd, { color: colors.text }]}>{formatMoney(cap.amountMinor, cap.currency)}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('uiClose')}
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: withAlpha(colors.background, 0.6) }]}
                hitSlop={8}
                testID="home-split-close-btn"
              >
                <Icon name="close" size={18} color={colors.text} />
              </Pressable>
            </View>
            <View style={[styles.rule, { backgroundColor: withAlpha(cat.fill, 0.3) }]} />

            {oneTap && (groups.length > 0 || data.friends.length > 0) ? (
              <>
                <View style={styles.routeLabelRow}>
                  <Text style={[type.labelLg, { color: cat.onContainer }]}>{tr('uiOneTapEqualSplit')}</Text>
                  <Text style={[type.labelLg, { color: colors.textMuted }]}>{tr('uiMostUsedGroups')}</Text>
                </View>
                <View style={styles.routeGrid}>
                  {topGroups.map((g, idx) => (
                    <Tile key={g.id} label={g.name} icon="home" onPress={() => void quickSplit({ groupId: g.id })} testID={`home-route-group-${idx}`} />
                  ))}
                  {data.friends.slice(0, 3 - topGroups.length).map((f, idx) => (
                    <Tile key={f.id} label={f.displayName} icon="person" onPress={() => void quickSplit({ friendId: f.id })} testID={`home-route-friend-${idx}`} />
                  ))}
                </View>
              </>
            ) : null}

            <Pressable
              accessibilityRole="button"
              testID="home-split-choice-group"
              onPress={() => {
                onClose();
                onCustom(cap);
              }}
              style={[styles.customBtn, { backgroundColor: colors.primaryFill }]}
            >
              <Icon name="tune" size={20} color={colors.onPrimary} />
              <Text style={[type.titleMd, { color: colors.onPrimary }]}>{tr('uiCustomSplitExactItemized')}</Text>
            </Pressable>
            <View style={styles.actionsRow}>
              <Pressable
                accessibilityRole="button"
                testID="home-split-choice-personal"
                onPress={() => {
                  onClose();
                  onPersonal(cap);
                }}
                style={[styles.capBtn, styles.outlineBtn, { backgroundColor: withAlpha(colors.background, 0.6), borderColor: withAlpha(cat.fill, 0.3) }]}
              >
                <Text style={[type.labelLg, { color: colors.text }]}>{tr('uiPersonalOnly')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                testID="home-split-choice-later"
                onPress={onClose}
                style={[styles.capBtn, styles.outlineBtn, { backgroundColor: withAlpha(colors.background, 0.6), borderColor: withAlpha(cat.fill, 0.3) }]}
              >
                <Text style={[type.labelLg, { color: colors.text }]}>{tr('uiReviewLater')}</Text>
              </Pressable>
            </View>
          </View>
        );
      })() : null}
    </BottomSheet>
  );
}
