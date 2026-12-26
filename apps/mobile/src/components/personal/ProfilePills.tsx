import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SpaceKind } from '@divitap/core';
import { Button, Card, Input, Toggle, compactText, tokens, type, useTheme } from '@divitap/ui';
import { Icon } from '../Icon';
import type { LocalPersonalSpace } from '../../data/localDb';
import { useT } from '../../i18n';

/** Profile pills (All Profiles first) with a + button that opens the Create Personal Profile card. */
export function ProfilePills({
  spaces,
  selectedId,
  onSelect,
  onCreate,
}: {
  spaces: readonly LocalPersonalSpace[];
  /** null = All Profiles */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onCreate: (name: string, kind: SpaceKind) => Promise<void>;
}) {
  const tr = useT();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [isDebt, setIsDebt] = useState(false);
  const [busy, setBusy] = useState(false);

  const pill = (label: string, on: boolean, testID: string, onPress: () => void) => (
    <Pressable
      key={testID}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.pill, { backgroundColor: on ? colors.primaryFill : colors.surfaceLow, borderColor: on ? colors.primary : colors.border }]}
      testID={testID}
    >
      <Text {...compactText} style={[type.labelSm, { color: on ? colors.onPrimary : colors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onCreate(purpose.trim() ? `${name.trim()} · ${purpose.trim()}` : name.trim(), isDebt ? 'debt' : 'standard');
      setName('');
      setPurpose('');
      setIsDebt(false);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} testID="personal-profile-pills">
        {pill(tr('uiAllProfiles'), selectedId === null, 'personal-space-chip-all', () => onSelect(null))}
        {spaces.map((sp, idx) => pill(sp.name, selectedId === sp.id, `personal-space-chip-${idx}`, () => onSelect(sp.id)))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('uiNewProfile')}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((v) => !v)}
          style={[styles.plus, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}
          testID="personal-quick-new-space-btn"
        >
          <Icon name="add" size={20} color={colors.text} />
        </Pressable>
      </ScrollView>
      {open ? (
        <Card testID="personal-new-profile-card">
          <View style={styles.cardHead}>
            <Text style={[type.titleMd, { color: colors.text }]}>{tr('uiCreatePersonalProfile')}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={tr('uiClose')} onPress={() => setOpen(false)} testID="personal-new-profile-close-btn" hitSlop={8}>
              <Icon name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
          <Input label={tr('profileNameLabel')} value={name} onChangeText={setName} placeholder={tr('uiEGPersonal5')} testID="personal-new-space-input" />
          <Input label={tr('uiPurpose')} value={purpose} onChangeText={setPurpose} placeholder={tr('uiEGTravelDining')} testID="personal-new-profile-purpose-input" />
          <Toggle
            label={tr('uiDebtAccountTracksOutstandingCarryForward')}
            value={isDebt}
            onValueChange={setIsDebt}
            testID="personal-new-profile-debt-toggle"
          />
          <Button label={tr('uiCreateProfile')} disabled={busy || !name.trim()} testID="personal-create-space-btn" onPress={() => void create()} />
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.spacing.sm },
  row: { gap: tokens.spacing.sm, alignItems: 'center' },
  pill: { paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.sm, borderRadius: tokens.radius.pill, borderWidth: 1 },
  plus: { width: 36, height: 36, borderRadius: tokens.radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: tokens.spacing.sm },
});
