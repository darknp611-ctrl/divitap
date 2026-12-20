import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheet, Button, Card, tokens, type, useTheme } from '@divitap/ui';
import { CATEGORIES, detectCategory, type CategoryKey } from '../../data/categories';
import { parseMajorToMinor } from '../../utils/formatting';
import { withAlpha } from '../../utils/color';
import { CategoryOrb } from '../CategoryOrb';
import { Icon } from '../Icon';
import { money } from './money';

type Locale = Parameters<typeof parseMajorToMinor>[2];

/** Capture Payment: amount, auto-detected category and merchant. Saves to the routing inbox with no profile. */
export function QuickCaptureCard({
  currency,
  locale,
  onCapture,
}: {
  currency: string;
  locale: Locale;
  onCapture: (p: { amountMinor: number; merchant: string; category: string }) => Promise<void>;
}) {
  const { colors, categories } = useTheme();
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [manual, setManual] = useState<{ catKey: CategoryKey; subKey: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const auto = detectCategory(merchant);
  const cat = manual ? CATEGORIES.find((c) => c.key === manual.catKey) ?? auto.category : auto.category;
  const sub = manual ? cat.subs.find((s) => s.key === manual.subKey) ?? auto.sub : auto.sub;
  const isGeneral = cat.key === 'uncategorized';
  const label = isGeneral ? 'General' : `${cat.label} · ${sub.label}`;
  const source = manual ? 'Manual selection' : merchant.trim() ? 'Auto-detected' : 'Auto-detect ready';

  const save = async () => {
    const amountMinor = parseMajorToMinor(amountText, currency, locale);
    if (amountMinor === null || amountMinor <= 0) {
      setFeedback('Enter a positive amount (e.g. 18.50).');
      return;
    }
    const name = merchant.trim() || sub.label;
    setBusy(true);
    try {
      await onCapture({ amountMinor, merchant: name, category: sub.label });
      setFeedback(`Captured ${name} (${money(amountMinor, currency)}) — route it below`);
      setAmountText('');
      setMerchant('');
      setManual(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card testID="personal-capture-card">
      <View style={styles.head}>
        <Text style={[type.titleMd, { color: colors.text }]}>Capture Payment</Text>
        <View style={[styles.chip, { backgroundColor: colors.primaryContainer }]}>
          <Text style={[type.labelSm, { color: colors.primary }]}>Saves to inbox</Text>
        </View>
      </View>
      <View style={[styles.row, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
        <TextInput
          value={amountText}
          onChangeText={setAmountText}
          placeholder="0.00"
          placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad"
          accessibilityLabel={`Amount (${currency})`}
          style={[styles.amount, type.titleMd, { color: colors.text }]}
          testID="personal-capture-amount-input"
        />
        <CategoryOrb
          icon={sub.icon}
          fill={categories[cat.key].fill}
          label={label}
          onPress={() => setPickerOpen(true)}
          testID="personal-category-orb"
        />
        <TextInput
          value={merchant}
          onChangeText={(v) => {
            setMerchant(v);
            if (!v.trim()) setManual(null);
          }}
          placeholder="Merchant or note..."
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Merchant or note"
          style={[styles.merchant, type.bodyMd, { color: colors.text }]}
          testID="personal-capture-merchant-input"
        />
      </View>
      <View style={styles.detected}>
        <Text style={[type.labelLg, { color: colors.text }]} testID="personal-detected-category">{isGeneral ? 'General (Auto)' : label}</Text>
        <Text style={[type.labelSm, { color: colors.textMuted }]} testID="personal-detected-source">{source}</Text>
      </View>
      <Button label="Capture Payment" disabled={busy} icon={<Icon name="inbox" size={18} color={colors.onPrimary} />} testID="personal-capture-btn" onPress={() => void save()} />
      <Text style={[type.bodySm, { color: colors.textMuted }]}>Lands in the routing inbox below — pick any profile later.</Text>
      {feedback ? <Text style={[type.bodySm, { color: colors.primary }]} testID="personal-capture-feedback">{feedback}</Text> : null}

      <BottomSheet visible={pickerOpen} title="Category" subtitle="Auto-detected from description, or pick one" onClose={() => setPickerOpen(false)} hideDone testID="personal-category-sheet">
        <ScrollView style={styles.sheetScroll}>
          {CATEGORIES.map((c) => {
            const tone = categories[c.key];
            return (
              <View key={c.key} style={styles.group}>
                <Text style={[type.labelLg, { color: tone.fill }]}>{c.key === 'uncategorized' ? 'General' : c.label}</Text>
                <View style={styles.chips}>
                  {c.subs.map((s) => (
                    <Pressable
                      key={s.key}
                      accessibilityRole="button"
                      accessibilityLabel={s.label}
                      onPress={() => {
                        setManual({ catKey: c.key, subKey: s.key });
                        setPickerOpen(false);
                      }}
                      style={[styles.pick, { backgroundColor: withAlpha(tone.fill, 0.18), borderColor: tone.fill }]}
                      testID={`personal-category-pick-${s.key}`}
                    >
                      <Icon name={s.icon} size={16} color={tone.fill} />
                      <Text style={[type.labelSm, { color: tone.fill }]}>{s.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </BottomSheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chip: { paddingHorizontal: tokens.spacing.sm, paddingVertical: tokens.spacing.xs, borderRadius: tokens.radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm, borderWidth: 1, borderRadius: tokens.radius.md, padding: tokens.spacing.sm, marginVertical: tokens.spacing.sm },
  amount: { minWidth: 72, maxWidth: 110 },
  merchant: { flex: 1 },
  detected: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: tokens.spacing.sm },
  sheetScroll: { maxHeight: 420 },
  group: { marginBottom: tokens.spacing.md, gap: tokens.spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
  pick: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs, paddingHorizontal: tokens.spacing.sm, paddingVertical: tokens.spacing.xs, borderRadius: tokens.radius.pill, borderWidth: 1 },
});
