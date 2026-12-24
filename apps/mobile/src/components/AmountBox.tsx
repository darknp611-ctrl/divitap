import React from 'react';
import { StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { tokens, useTheme } from '@divitap/ui';

/** The big amount field of Add Expense and Settle Up. */
export function AmountBox({ currency, value, onChangeText, label, style, testID }: {
  currency: string;
  value: string;
  onChangeText: (text: string) => void;
  label: string;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }, style]}>
      <Text style={[styles.currency, { color: colors.primary }]}>{currency}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder="0.00"
        placeholderTextColor={colors.textMuted}
        keyboardType="decimal-pad"
        accessibilityLabel={label}
        style={[styles.input, { color: colors.text }]}
        testID={testID}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm, borderWidth: 1, borderRadius: tokens.radius.lg, paddingHorizontal: tokens.spacing.md },
  currency: { fontSize: tokens.typography.sizes.title, fontWeight: tokens.typography.weights.bold },
  input: { flex: 1, fontSize: tokens.typography.sizes.display, fontWeight: tokens.typography.weights.bold, paddingVertical: tokens.spacing.sm },
});
