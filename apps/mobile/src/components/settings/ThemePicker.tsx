import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tokens, type, useTheme, type ThemeMode } from '@divitap/ui';
import { Icon } from '../Icon';
import { withAlpha } from '../../utils/color';
import { useT, type TranslationKey } from '../../i18n';

const LABEL: Record<ThemeMode, TranslationKey> = { light: 'uiLight', dark: 'uiDark', system: 'themeSystem' };

/** A tiny drawing of the app in one scheme, painted with that scheme's own tokens. */
function Swatch({ scheme }: { scheme: 'light' | 'dark' }) {
  const c = tokens.colors[scheme];
  return (
    <View style={[styles.swatch, { backgroundColor: c.background }]}>
      <View style={[styles.swatchHero, { backgroundColor: c.primaryFill }]} />
      <View style={[styles.swatchRow, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={[styles.swatchDot, { backgroundColor: c.owed }]} />
        <View style={[styles.swatchLine, { backgroundColor: c.textMuted }]} />
      </View>
      <View style={[styles.swatchRow, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={[styles.swatchDot, { backgroundColor: c.owe }]} />
        <View style={[styles.swatchLine, { backgroundColor: c.textMuted, width: '40%' }]} />
      </View>
    </View>
  );
}

/** Three preview cards in place of text chips: what you pick is what you see. */
export function ThemePicker({ mode, onChange }: { mode: ThemeMode; onChange: (m: ThemeMode) => void }) {
  const tr = useT();
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      {(['light', 'dark', 'system'] as const).map((m) => {
        const on = mode === m;
        return (
          <Pressable
            key={m}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={tr('uiTheme0', tr(LABEL[m]).toLowerCase())}
            onPress={() => onChange(m)}
            testID={`settings-theme-${m}`}
            style={({ pressed }) => [
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: on ? colors.primary : colors.border,
                borderWidth: on ? 2 : 1,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View style={styles.preview}>
              {m === 'system' ? (
                <View style={styles.split}>
                  <View style={styles.half}>
                    <Swatch scheme="light" />
                  </View>
                  <View style={[styles.half, styles.halfRight]}>
                    <Swatch scheme="dark" />
                  </View>
                </View>
              ) : (
                <Swatch scheme={m} />
              )}
            </View>
            <View style={styles.label}>
              <Text style={[type.labelLg, { color: colors.text }]}>{tr(LABEL[m])}</Text>
              <View style={[styles.check, { backgroundColor: on ? colors.primaryFill : withAlpha(colors.text, 0.08) }]}>
                {on ? <Icon name="check" size={14} color={colors.onPrimary} /> : null}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: tokens.spacing.sm },
  card: { flex: 1, borderRadius: tokens.radius.card, padding: tokens.spacing.sm, gap: tokens.spacing.sm },
  preview: { height: 96, borderRadius: tokens.radius.md, overflow: 'hidden' },
  split: { flex: 1, flexDirection: 'row' },
  half: { flex: 1, overflow: 'hidden' },
  halfRight: { marginLeft: -1 },
  swatch: { flex: 1, padding: 8, gap: 6 },
  swatchHero: { height: 22, borderRadius: 7 },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 5, borderRadius: 6, borderWidth: 1 },
  swatchDot: { width: 8, height: 8, borderRadius: 4 },
  swatchLine: { height: 4, borderRadius: 2, width: '60%', opacity: 0.6 },
  label: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  check: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
