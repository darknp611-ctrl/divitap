import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { compactText, useTheme } from '@divitap/ui';
import { styles } from './styles';

/** Compact selectable pill used across this screen (the shared Chip is 48 tall). */
export function Pill({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const fg = selected ? colors.onPrimary : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={[
        styles.pill,
        selected
          ? { backgroundColor: colors.primaryFill, borderColor: colors.primaryFill }
          : { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
      ]}
    >
      <Text {...compactText} style={[styles.pillLabel, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function SectionHead({ title, note, noteTone }: { title: string; note?: string; noteTone?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHead}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {note ? <Text style={[styles.sectionNote, { color: noteTone ?? colors.primary }]}>{note}</Text> : null}
    </View>
  );
}
