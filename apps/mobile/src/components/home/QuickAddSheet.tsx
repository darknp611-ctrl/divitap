import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { BottomSheet, type, useTheme } from '@divitap/ui';
import { t, useT } from '../../i18n';
import { Icon } from '../Icon';
import { withAlpha } from '../../utils/color';
import type { Route } from '../../types/navigation';
import type { AppLocale } from '../../i18n';
import { styles } from './styles';

export function QuickAddSheet({ visible, locale, onNavigate, onClose }: { visible: boolean; locale: AppLocale; onNavigate: (route: Route) => void; onClose: () => void }) {
  const tr = useT();
  const { colors } = useTheme();
  return (
    <BottomSheet
      visible={visible}
      title={t(locale, 'quickAddBtn')}
      subtitle={tr('uiChooseHowToLogAnExpense')}
      onClose={onClose}
      testID="home-quick-add-sheet"
    >
      <View style={styles.quickRow}>
        <Pressable
          accessibilityRole="button"
          testID="quick-add-expense-btn"
          onPress={() => {
            onClose();
            onNavigate({ name: 'addExpense' });
          }}
          style={[styles.quickTile, { backgroundColor: colors.primaryContainer, borderColor: withAlpha(colors.primary, 0.4) }]}
        >
          <View style={[styles.quickIcon, { backgroundColor: colors.primaryFill }]}>
            <Icon name="edit-note" size={22} color={colors.onPrimary} />
          </View>
          <View style={styles.flex}>
            <Text style={[type.titleMd, { color: colors.onPrimaryContainer }]}>{tr('uiAddExpense')}</Text>
            <Text style={[type.bodySm, { color: colors.onPrimaryContainer }]}>{tr('uiManual')}</Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="home-receipt-ocr-btn"
          onPress={() => {
            onClose();
            onNavigate({ name: 'captureHealth' });
          }}
          style={[styles.quickTile, { backgroundColor: colors.pendingContainer, borderColor: withAlpha(colors.pending, 0.4) }]}
        >
          <View style={[styles.quickIcon, { backgroundColor: colors.pending }]}>
            <Icon name="document-scanner" size={22} color={colors.onPending} />
          </View>
          <View style={styles.flex}>
            <Text style={[type.titleMd, { color: colors.pending }]}>{tr('uiScanReceipt')}</Text>
            <Text style={[type.bodySm, { color: colors.pending }]}>{tr('uiCamera')}</Text>
          </View>
        </Pressable>
      </View>
    </BottomSheet>
  );
}
