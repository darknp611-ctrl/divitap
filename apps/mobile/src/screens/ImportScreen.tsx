import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { File } from 'expo-file-system';
import { planImport, readImportFile, suggestSelf, type ImportFile, type ImportPlan } from '@divitap/core';
import { Banner, Button, Card, Chip, Input, ListItem, Toggle, TopBar, tokens, type, useTheme } from '@divitap/ui';
import type { ImportTarget } from '../data/repository';
import { t, type TranslationKey } from '../i18n';
import { reportError } from '../observability';
import type { AppDataSnapshot } from '../types/navigation';
import { formatMoney } from '../utils/money';

const CSV_TYPES = ['text/csv', 'text/comma-separated-values', 'application/csv', 'application/vnd.ms-excel', 'text/plain'];
const MAX_BYTES = 5_000_000;
const SHOWN = 5;
const SHOWN_ERRORS = 10;

const localDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export interface ImportScreenProps {
  data: AppDataSnapshot;
  onImport: (plan: ImportPlan, target: ImportTarget) => Promise<void>;
  onBack: () => void;
}

/** Choose a CSV file, see exactly what it would add, then import all of it or nothing. */
export function ImportScreen({ data, onImport, onBack }: ImportScreenProps) {
  const { colors } = useTheme();
  const locale = data.locale;
  const say = (key: TranslationKey, fill: Readonly<Record<string, string | number>> = {}) =>
    Object.entries(fill).reduce((text, [k, v]) => text.replace(`{${k}}`, () => String(v)), t(locale, key));

  const [file, setFile] = useState<ImportFile | null>(null);
  const [selfColumn, setSelfColumn] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState(t(locale, 'importDefaultGroup'));
  const [picks, setPicks] = useState<Readonly<Record<string, string>>>({});
  const [keepLikelyRepeats, setKeepLikelyRepeats] = useState(false);
  const [problem, setProblem] = useState<TranslationKey | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const groups = data.groups.filter((g) => !g.archivedAt);
  const plan = useMemo(() => {
    if (!file) return null;
    const group = data.groups.find((g) => g.id === groupId);
    return planImport(file, {
      selfId: data.currentUserId,
      selfColumn,
      homeCurrency: data.homeCurrency,
      friends: data.friends.map((f) => ({ id: f.id, name: f.displayName, email: f.placeholderEmail })),
      group: group
        ? {
            id: group.id,
            currency: data.homeCurrency,
            members: data.groupMembers
              .filter((m) => m.groupId === group.id && m.leftAtMs === null)
              .map((m) => ({ id: m.userId ?? m.id, name: m.displayName })),
          }
        : null,
      // Everything on the phone, so a file imported twice into different places is noticed too.
      existing: data.ledgerEntries.map((e) => ({
        key: e.idempotencyKey,
        date: localDate(e.createdAtMs),
        amountMinor: e.amountMinor,
        currency: e.currency,
        description: e.description,
      })),
      picks,
      keepLikelyRepeats,
    });
  }, [file, data, groupId, selfColumn, picks, keepLikelyRepeats]);

  const choose = async () => {
    setProblem(null);
    setImported(null);
    setBusy(true);
    try {
      const picked = await File.pickFileAsync({ mimeTypes: CSV_TYPES });
      if (picked.canceled) return;
      if (picked.result.size > MAX_BYTES) {
        setFile(null);
        setProblem('importErr_tooMany');
        return;
      }
      const next = readImportFile(await picked.result.text(), data.homeCurrency);
      setFile(next);
      setSelfColumn(suggestSelf(next, data.currentUserName));
      setGroupId(null);
      setPicks({});
      setKeepLikelyRepeats(false);
    } catch (err) {
      reportError(err, 'import-read');
      setFile(null);
      setProblem('importFailed');
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!file || !plan) return;
    setProblem(null);
    setBusy(true);
    try {
      await onImport(plan, {
        selfId: data.currentUserId,
        selfColumn,
        selfName: data.currentUserName,
        groupId,
        groupName: groupName.trim() || t(locale, 'importDefaultGroup'),
        emails: Object.fromEntries(file.people.map((p) => [p.name, p.email])),
      });
      setImported(plan.entries.length);
      setFile(null);
    } catch (err) {
      reportError(err, 'import-data');
      setProblem('importFailed');
    } finally {
      setBusy(false);
    }
  };

  const nameOf = (id: string) =>
    data.friends.find((f) => f.id === id)?.displayName ?? data.groupMembers.find((m) => (m.userId ?? m.id) === id)?.displayName ?? '';
  const emailOf = (id: string) => data.friends.find((f) => f.id === id)?.placeholderEmail;
  const names = (list: readonly string[]) =>
    list.length > SHOWN ? `${list.slice(0, SHOWN).join(', ')} ${say('importMore', { n: list.length - SHOWN })}` : list.join(', ');

  // Two people share a balance; more than two need a group.
  const needsGroup = file?.shape === 'expenses' && file.people.length > 2;
  const blocked = (code: string) => plan?.blockers.some((b) => b.code === code) ?? false;
  const line = (text: string, id?: string) => (
    <Text key={text} style={[type.bodyMd, { color: colors.textMuted }]} testID={id}>
      {text}
    </Text>
  );
  const heading = (text: string) => <Text style={[type.titleMd, { color: colors.text }]}>{text}</Text>;

  return (
    <View style={styles.root} testID="import-screen">
      <TopBar title={t(locale, 'importDataBtn')} onBack={onBack} backTestID="screen-back-btn" />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {imported !== null ? <Banner tone="success" title={say('importDone', { n: imported })} testID="import-done-banner" /> : null}
        {problem ? <Banner tone="error" title={t(locale, problem)} testID="import-error-banner" /> : null}

        <Card style={styles.card}>
          {line(t(locale, 'importIntro'))}
          <Button label={t(locale, 'importChooseFileBtn')} variant="secondary" disabled={busy} onPress={() => void choose()} testID="import-choose-btn" />
        </Card>

        {file && file.errors.length > 0 ? (
          <Card style={styles.card} testID="import-errors-card">
            <Banner tone="error" title={t(locale, 'importErrorsTitle')} />
            {file.errors.slice(0, SHOWN_ERRORS).map((e) => line(say('importErrorLine', { line: e.line, problem: t(locale, `importErr_${e.code}`) })))}
            {file.errors.length > SHOWN_ERRORS ? line(say('importMore', { n: file.errors.length - SHOWN_ERRORS })) : null}
          </Card>
        ) : null}

        {file && file.errors.length === 0 && file.shape === 'expenses' ? (
          <Card style={styles.card}>
            {heading(t(locale, 'importWhoAreYou'))}
            <View style={styles.chips}>
              {file.people.map((p, idx) => (
                <Chip key={p.name} label={p.name} selected={selfColumn === p.name} onPress={() => setSelfColumn(p.name)} testID={`import-self-${idx}`} />
              ))}
            </View>
            {needsGroup ? (
              <>
                {heading(t(locale, 'importWhereTo'))}
                <View style={styles.chips}>
                  <Chip label={t(locale, 'importNewGroup')} selected={groupId === null} onPress={() => setGroupId(null)} testID="import-group-new" />
                  {groups.map((g, idx) => (
                    <Chip key={g.id} label={g.name} selected={groupId === g.id} onPress={() => setGroupId(g.id)} testID={`import-group-${idx}`} />
                  ))}
                </View>
                {groupId === null ? (
                  <Input label={t(locale, 'importGroupName')} value={groupName} onChangeText={(v) => setGroupName(v.slice(0, 80))} testID="import-group-name-input" />
                ) : null}
              </>
            ) : null}
          </Card>
        ) : null}

        {plan?.blockers.map((b) =>
          b.code === 'pickPerson' ? (
            <Card key={b.person} style={styles.card}>
              {heading(say('importPickPerson', { name: b.person }))}
              <View style={styles.chips}>
                {b.options.map((id, idx) => (
                  <Chip
                    key={id}
                    label={emailOf(id) ? `${nameOf(id)} (${emailOf(id)})` : `${nameOf(id)} ${idx + 1}`}
                    onPress={() => setPicks((prev) => ({ ...prev, [b.person]: id }))}
                    testID={`import-pick-${idx}`}
                  />
                ))}
                <Chip label={t(locale, 'importSomeoneNew')} onPress={() => setPicks((prev) => ({ ...prev, [b.person]: 'new' }))} testID="import-pick-new" />
              </View>
            </Card>
          ) : null
        )}

        {file && plan && !blocked('badRows') && !blocked('pickSelf') ? (
          <Card style={styles.card} testID="import-preview-card">
            {heading(say('importReady', { n: plan.entries.length }))}
            {plan.newPeople.length > 0 ? line(say('importNewPeople', { names: names(plan.newPeople) })) : null}
            {Object.keys(plan.matched).length > 0 ? line(say('importMatched', { names: names(Object.keys(plan.matched)) })) : null}
            {plan.exactRepeats > 0 ? line(say('importExact', { n: plan.exactRepeats }), 'import-exact-repeats') : null}
            {plan.foreignRows > 0 ? line(say('importForeign', { n: plan.foreignRows })) : null}
            {file.reduced > 0 ? line(say('importReduced', { n: file.reduced })) : null}
            {file.noEffect > 0 ? line(say('importNoEffect', { n: file.noEffect })) : null}
            {file.totalsMatch === true ? line(t(locale, 'importTotalsOk')) : null}
            {file.totalsMatch === false ? <Banner tone="warning" title={t(locale, 'importTotalsBad')} testID="import-totals-banner" /> : null}
            {plan.likelyRepeats > 0 ? (
              <>
                <Banner tone="warning" title={say('importLikely', { n: plan.likelyRepeats })} testID="import-likely-banner" />
                <Toggle label={t(locale, 'importKeepLikely')} value={keepLikelyRepeats} onValueChange={setKeepLikelyRepeats} testID="import-keep-likely-toggle" />
              </>
            ) : null}
            {plan.entries.slice(0, SHOWN).map((e, idx) => (
              <ListItem
                key={e.line}
                title={e.description}
                subtitle={[e.dateIso, e.friend].filter(Boolean).join(' • ')}
                right={<Text style={[type.titleMd, { color: colors.text }]}>{formatMoney(e.amountMinor, e.currency)}</Text>}
                testID={`import-row-${idx}`}
              />
            ))}
            {plan.entries.length > SHOWN ? line(say('importMore', { n: plan.entries.length - SHOWN })) : null}
            {blocked('groupFull') ? <Banner tone="error" title={t(locale, 'importGroupFull')} /> : null}
            {blocked('tooManyPeople') ? <Banner tone="error" title={t(locale, 'importTooManyPeople')} /> : null}
            {blocked('nothingNew') ? <Banner tone="info" title={t(locale, 'importNothingNew')} testID="import-nothing-new" /> : null}
            <Button
              label={say('importRunBtn', { n: plan.entries.length })}
              disabled={busy || plan.blockers.length > 0}
              onPress={() => void run()}
              testID="import-run-btn"
            />
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: tokens.spacing.md, gap: tokens.spacing.md },
  card: { gap: tokens.spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
});
