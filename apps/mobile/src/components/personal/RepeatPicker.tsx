import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RecurrenceFrequency } from '@divitap/core';
import { Chip, tokens, type, useTheme } from '@divitap/ui';
import { t, type AppLocale } from '../../i18n';
import { Icon } from '../Icon';

const CHOICES = [
  { value: null, key: 'repeatOff' },
  { value: 'weekly', key: 'repeatWeekly' },
  { value: 'biweekly', key: 'repeatBiweekly' },
  { value: 'monthly', key: 'repeatMonthly' },
  { value: 'yearly', key: 'repeatYearly' },
] as const;

export const repeatName = (value: RecurrenceFrequency | null, locale: AppLocale): string =>
  t(locale, (CHOICES.find((c) => c.value === value) ?? CHOICES[0]).key);

/** One line saying how often a payment repeats; tapping it shows the choices. */
export function RepeatPicker({ value, onChange, locale, testID }: {
  value: RecurrenceFrequency | null;
  onChange: (next: RecurrenceFrequency | null) => void;
  locale: AppLocale;
  testID: string;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${t(locale, 'repeatLabel')}: ${repeatName(value, locale)}`}
        onPress={() => setOpen((v) => !v)}
        style={[styles.line, { backgroundColor: value ? colors.primaryContainer : colors.surfaceMuted, borderColor: value ? colors.primary : colors.border }]}
        testID={testID}
      >
        <Icon name="autorenew" size={18} color={value ? colors.primary : colors.textMuted} />
        <Text style={[type.labelLg, styles.flex, { color: colors.text }]}>{t(locale, 'repeatLabel')}</Text>
        <Text style={[type.labelLg, { color: value ? colors.primary : colors.textMuted }]}>{repeatName(value, locale)}</Text>
        <Icon name="expand-more" size={18} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <View style={styles.chips}>
          {CHOICES.map((c) => (
            <Chip
              key={c.key}
              label={t(locale, c.key)}
              tone="primary"
              selected={value === c.value}
              onPress={() => {
                onChange(c.value);
                setOpen(false);
              }}
              testID={`${testID}-${c.value ?? 'off'}`}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.spacing.sm, marginBottom: tokens.spacing.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm, minHeight: 44, borderWidth: 1, borderRadius: tokens.radius.md, paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
});
