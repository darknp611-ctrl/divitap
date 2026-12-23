import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { PRESET_AVATARS, PresetAvatar } from './PresetAvatar';

export interface AvatarPickerProps {
  /** Number of the chosen premade picture, or null. */
  selected: number | null;
  onPreset: (index: number) => void;
  onGallery: () => void;
  /** Left out when there is no picture to remove. */
  onRemove?: () => void;
  disabled?: boolean;
  /** `preset` holds {n}. */
  labels: { readonly gallery: string; readonly remove: string; readonly preset: string };
}

export function AvatarPicker({ selected, onPreset, onGallery, onRemove, disabled = false, labels }: AvatarPickerProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} testID="avatar-picker">
      <View style={styles.grid}>
        {Array.from({ length: PRESET_AVATARS }, (_, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={labels.preset.replace('{n}', String(i + 1))}
            accessibilityState={{ selected: selected === i, disabled }}
            disabled={disabled}
            onPress={() => onPreset(i)}
            testID={`avatar-preset-${i}`}
            style={[styles.cell, { borderColor: selected === i ? colors.primary : 'transparent' }]}
          >
            <PresetAvatar index={i} size={40} />
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <Button label={labels.gallery} variant="secondary" style={styles.flex} disabled={disabled} onPress={onGallery} testID="avatar-gallery-btn" />
        {onRemove ? <Button label={labels.remove} variant="ghost" style={styles.flex} disabled={disabled} onPress={onRemove} testID="avatar-remove-btn" /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.spacing.md },
  // Six per row on every width; the touch area stays 48.
  grid: { flexDirection: 'row', flexWrap: 'wrap', width: 6 * 48, alignSelf: 'center' },
  cell: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: tokens.spacing.sm },
  flex: { flex: 1 },
});
