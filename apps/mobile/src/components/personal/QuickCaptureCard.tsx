import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { canRouteTo, INCOME_CATEGORIES, type PersonalEntryKind, type RecurrenceFrequency } from '@divitap/core';
import { BottomSheet, Button, Card, Chip, compactText, tokens, type, useTheme } from '@divitap/ui';
import { t, type AppLocale, useT } from '../../i18n';
import { CATEGORIES, detectCategory, type CategoryKey } from '../../data/categories';
import { parseMajorToMinor } from '../../utils/formatting';
import { withAlpha } from '../../utils/color';
import { CategoryOrb } from '../CategoryOrb';
import { Icon } from '../Icon';
import { personalMoney as money } from '../../utils/money';
import { RepeatPicker } from './RepeatPicker';

/** Capture Payment: an expense with an auto-detected category, or an earning with its source. Goes into the open profile, or waits for one. */
export function QuickCaptureCard({
  currency,
  profile,
  locale,
  onCapture,
}: {
  currency: string;
  /** Null: All Profiles is open, so the payment waits until one is picked. */
  profile: { readonly name: string; readonly currency: string; readonly kind?: string } | null;
  locale: AppLocale;
  onCapture: (p: { amountMinor: number; merchant: string; category: string; kind: PersonalEntryKind; repeat: RecurrenceFrequency | null }) => Promise<void>;
}) {
  const tr = useT();
  const { colors, categories } = useTheme();
  const [kind, setKind] = useState<PersonalEntryKind>('expense');
  const [source, setSource] = useState<string>(INCOME_CATEGORIES[0]);
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [manual, setManual] = useState<{ catKey: CategoryKey; subKey: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [repeat, setRepeat] = useState<RecurrenceFrequency | null>(null);
  // A payment that still waits for a profile can be made recurring once it has one.
  const canRepeat = profile !== null && canRouteTo(profile, { currency, kind });

  const auto = detectCategory(merchant);
  const cat = manual ? CATEGORIES.find((c) => c.key === manual.catKey) ?? auto.category : auto.category;
  const sub = manual ? cat.subs.find((s) => s.key === manual.subKey) ?? auto.sub : auto.sub;
  const isGeneral = cat.key === 'uncategorized';
  const label = isGeneral ? 'General' : `${cat.label} · ${sub.label}`;
  const earning = kind === 'income';
  const detectedNote = manual ? tr('uiManualSelection') : merchant.trim() ? tr('uiAutoDetected') : tr('uiAutoDetectReady');

  const save = async () => {
    const amountMinor = parseMajorToMinor(amountText, currency, locale);
    if (amountMinor === null || amountMinor <= 0) {
      setFeedback(tr('uiEnterAPositiveAmountEG'));
      return;
    }
    const category = earning ? source : sub.label;
    const name = merchant.trim() || category;
    setBusy(true);
    try {
      await onCapture({ amountMinor, merchant: name, category, kind, repeat: canRepeat ? repeat : null });
      const what = `${name}, ${money(amountMinor, currency)}`;
      setFeedback(
        !profile
          ? tr('ui0Captured1PickItsProfile', earning ? tr('uiEarning') : tr('uiExpense'), what)
          : canRouteTo(profile, { currency, kind })
            ? t(locale, 'captureSaved').replace('{name}', () => profile.name).replace('{what}', () => what)
            : t(locale, 'captureOther')
      );
      setAmountText('');
      setMerchant('');
      setManual(null);
      setRepeat(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card testID="personal-capture-card">
      <View style={styles.head}>
        <Text style={[type.titleMd, { color: colors.text }]}>{tr('uiCapturePayment')}</Text>
        <View style={[styles.chip, { backgroundColor: colors.primaryContainer }]}>
          <Text style={[type.labelSm, { color: colors.primary }]} numberOfLines={1}>
            {profile ? t(locale, 'captureTo').replace('{name}', () => profile.name) : tr('uiSavesToInbox')}
          </Text>
        </View>
      </View>
      <View style={[styles.kinds, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]} accessibilityRole="tablist">
        {(['expense', 'income'] as const).map((k) => {
          const on = kind === k;
          return (
            <Pressable
              key={k}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              hitSlop={4}
              onPress={() => {
                setKind(k);
                setFeedback(null);
              }}
              style={[styles.kind, on && { backgroundColor: k === 'income' ? colors.owed : colors.primaryFill }]}
              testID={`personal-capture-kind-${k}`}
            >
              <Text style={[type.labelLg, { color: on ? (k === 'income' ? colors.onOwed : colors.onPrimary) : colors.textMuted }]}>
                {k === 'income' ? tr('uiEarning') : tr('uiExpense')}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.row, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
        <TextInput
          value={amountText}
          onChangeText={setAmountText}
          placeholder="0.00"
          placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad"
          accessibilityLabel={tr('uiAmount0', currency)}
          style={[styles.amount, type.titleMd, { color: colors.text }]}
          testID="personal-capture-amount-input"
        />
        {earning ? null : (
        <CategoryOrb
          icon={sub.icon}
          fill={categories[cat.key].fill}
          label={label}
          onPress={() => setPickerOpen(true)}
          testID="personal-category-orb"
        />
        )}
        <TextInput
          value={merchant}
          onChangeText={(v) => {
            setMerchant(v);
            if (!v.trim()) setManual(null);
          }}
          placeholder={earning ? tr('uiFromOrANote') : tr('uiMerchantOrNote')}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={earning ? tr('uiFromOrANoteV2') : tr('uiMerchantOrNoteV2')}
          style={[styles.merchant, type.bodyMd, { color: colors.text }]}
          testID="personal-capture-merchant-input"
        />
      </View>
      {earning ? (
        <View style={[styles.chips, styles.sources]}>
          {INCOME_CATEGORIES.map((c) => (
            <Chip key={c} label={c} tone="primary" selected={source === c} onPress={() => setSource(c)} testID={`personal-capture-source-${c}`} />
          ))}
        </View>
      ) : (
      <View style={styles.detected}>
        <Text style={[type.labelLg, { color: colors.text }]} testID="personal-detected-category">{isGeneral ? tr('uiGeneralAuto') : label}</Text>
        <Text style={[type.labelSm, { color: colors.textMuted }]} testID="personal-detected-source">{detectedNote}</Text>
      </View>
      )}
      {canRepeat ? <RepeatPicker value={repeat} onChange={setRepeat} locale={locale} testID="personal-capture-repeat" /> : null}
      <Button label={earning ? tr('uiCaptureEarning') : tr('uiCapturePayment')} disabled={busy} icon={<Icon name="inbox" size={18} color={colors.onPrimary} />} testID="personal-capture-btn" onPress={() => void save()} />
      <Text style={[type.bodySm, { color: colors.textMuted }]}>{tr('uiOnlyYouSeeThisItNever')}</Text>
      {feedback ? <Text style={[type.bodySm, { color: colors.primary }]} testID="personal-capture-feedback">{feedback}</Text> : null}

      <BottomSheet visible={pickerOpen} title={tr('repCategory')} subtitle={tr('uiAutoDetectedFromDescriptionOrPick')} onClose={() => setPickerOpen(false)} hideDone testID="personal-category-sheet">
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
                      <Text {...compactText} style={[type.labelSm, { color: tone.fill }]}>{s.label}</Text>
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
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: tokens.spacing.sm },
  chip: { flexShrink: 1, paddingHorizontal: tokens.spacing.sm, paddingVertical: tokens.spacing.xs, borderRadius: tokens.radius.pill },
  kinds: { flexDirection: 'row', gap: tokens.spacing.xs, padding: tokens.spacing.xs, borderWidth: 1, borderRadius: tokens.radius.pill, marginTop: tokens.spacing.sm },
  kind: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  sources: { marginBottom: tokens.spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm, borderWidth: 1, borderRadius: tokens.radius.md, padding: tokens.spacing.sm, marginVertical: tokens.spacing.sm },
  amount: { minWidth: 72, maxWidth: 110 },
  merchant: { flex: 1 },
  detected: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: tokens.spacing.sm },
  sheetScroll: { maxHeight: 420 },
  group: { marginBottom: tokens.spacing.md, gap: tokens.spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
  pick: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs, paddingHorizontal: tokens.spacing.sm, paddingVertical: tokens.spacing.xs, borderRadius: tokens.radius.pill, borderWidth: 1 },
});
