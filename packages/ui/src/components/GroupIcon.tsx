import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GROUP_ICON_COUNT } from '@divitap/core';
import { Briefcase, Car, Dumbbell, Gamepad2, Gift, GraduationCap, Heart, House, Music, Plane, ShoppingCart, Utensils } from 'lucide-react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

// The number is saved with the group: add new icons at the end and never reorder.
const ICONS = [House, Plane, Utensils, Car, ShoppingCart, Heart, Briefcase, GraduationCap, Gift, Music, Gamepad2, Dumbbell];

export function GroupIcon({ index, color, size }: { index: number; color: string; size: number }) {
  const Icon = ICONS[index] ?? House;
  return <Icon color={color} size={size} />;
}

export interface GroupIconPickerProps {
  selected: number | null;
  onPick: (index: number) => void;
  disabled?: boolean;
  /** Holds {n}. */
  label: string;
}

export function GroupIconPicker({ selected, onPick, disabled = false, label }: GroupIconPickerProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.grid} testID="group-icon-picker">
      {Array.from({ length: GROUP_ICON_COUNT }, (_, i) => (
        <Pressable
          key={i}
          accessibilityRole="button"
          accessibilityLabel={label.replace('{n}', String(i + 1))}
          accessibilityState={{ selected: selected === i, disabled }}
          disabled={disabled}
          onPress={() => onPick(i)}
          testID={`group-icon-${i}`}
          style={[styles.cell, { borderColor: selected === i ? colors.primary : 'transparent' }]}
        >
          <GroupIcon index={i} color={selected === i ? colors.primary : colors.textMuted} size={24} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Six per row on every width, as in the profile picture picker.
  grid: { flexDirection: 'row', flexWrap: 'wrap', width: 6 * 48, alignSelf: 'center' },
  cell: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, alignItems: 'center', justifyContent: 'center', padding: tokens.spacing.xs },
});
