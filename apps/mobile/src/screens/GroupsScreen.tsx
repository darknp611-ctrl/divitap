import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Plus, Users } from 'lucide-react-native';
import {
  computeConvertedNetBalances,
  resolveEffectiveExpenses,
  simplifyDebts,
} from '@divitap/core';
import {
  Amount,
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  ListItem,
  Toggle,
  tokens,
  useTheme,
} from '@divitap/ui';
import { InviteCard, JoinCard } from '../components/GroupInvites';
import { ScreenHeader } from '../components/ScreenHeader';
import { formatMinorPlain } from '../utils/formatting';
import type { GroupMode } from '../data/localDb';
import { t, type AppLocale } from '../i18n';
import { PageTitle } from '../components/PageTitle';
import type { AppDataSnapshot, Route } from '../types/navigation';

export interface GroupsScreenProps {
  data: AppDataSnapshot;
  selectedGroupId: string | null;
  onSelectGroup: (groupId: string | null) => void;
  onCreateGroup: (
    name: string,
    extraMemberNames: string[],
    groupMode: GroupMode,
    tripCurrency: string | null
  ) => Promise<void>;
  onUpdateGroupMode: (
    groupId: string,
    groupMode: GroupMode,
    tripCurrency: string | null
  ) => Promise<void>;
  onAddMember: (groupId: string, displayName: string) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onArchiveGroup: (groupId: string) => Promise<void>;
  onCreateBalanceLink: (params: {
    groupId: string;
    title: string;
    currency: string;
    summary: ReadonlyArray<{ fromName: string; toName: string; amountMinor: number }>;
  }) => Promise<void>;
  onRevokeBalanceLink: (id: string) => Promise<void>;
  onToggleRecurringRule: (id: string, active: boolean) => Promise<void>;
  onRunDueRecurring: () => Promise<number>;
  onImportSplitwiseCsv: (
    groupId: string,
    csvText: string
  ) => Promise<{ imported: number; warnings: string[] }>;
  onNavigate: (route: Route) => void;
  /** Code from a divitap://join/<code> link; joining still needs the user's tap. */
  joinCode?: string | null;
  onJoined: () => Promise<void>;
}

const SAMPLE_SPLITWISE_CSV = [
  'Date,Description,Category,Cost,Currency,You,Sam',
  '2026-12-01,Train Tickets,Travel,40.00,USD,20.00,-20.00',
  '2026-12-02,Museum Pass,Entertainment,30.00,USD,-15.00,15.00',
].join('\n');

const GROUP_MODES: ReadonlyArray<{ readonly id: GroupMode; readonly key: 'groupModeStandard' | 'groupModeHousehold' | 'groupModeTrip' }> = [
  { id: 'standard', key: 'groupModeStandard' },
  { id: 'household', key: 'groupModeHousehold' },
  { id: 'trip', key: 'groupModeTrip' },
];

function groupModeLabel(locale: AppLocale, mode: GroupMode): string {
  if (mode === 'household') return t(locale, 'groupModeHousehold');
  if (mode === 'trip') return t(locale, 'groupModeTrip');
  return t(locale, 'groupModeStandard');
}

export function GroupsScreen({
  data,
  selectedGroupId,
  onSelectGroup,
  onCreateGroup,
  onUpdateGroupMode,
  onAddMember,
  onRemoveMember,
  onArchiveGroup,
  onCreateBalanceLink,
  onRevokeBalanceLink,
  onToggleRecurringRule,
  onRunDueRecurring,
  onImportSplitwiseCsv,
  onNavigate,
  joinCode,
  onJoined,
}: GroupsScreenProps) {
  const { colors } = useTheme();
  const [groupName, setGroupName] = useState('');
  const [initialMembers, setInitialMembers] = useState('');
  const [newGroupMode, setNewGroupMode] = useState<GroupMode>('standard');
  const [newTripCurrency, setNewTripCurrency] = useState(data.homeCurrency);
  const [detailTripCurrency, setDetailTripCurrency] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [csvText, setCsvText] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedGroup = data.groups.find((g) => g.id === selectedGroupId) ?? null;

  const handleCreate = async () => {
    if (!groupName.trim()) return;
    setBusy(true);
    try {
      const extras = initialMembers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const cleanTripCur =
        newGroupMode === 'trip' ? newTripCurrency.trim().toUpperCase() || data.homeCurrency : null;
      await onCreateGroup(groupName.trim(), extras, newGroupMode, cleanTripCur);
      setGroupName('');
      setInitialMembers('');
      setNewGroupMode('standard');
      setNewTripCurrency(data.homeCurrency);
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async () => {
    if (!selectedGroup || !newMemberName.trim()) return;
    setBusy(true);
    try {
      await onAddMember(selectedGroup.id, newMemberName.trim());
      setNewMemberName('');
    } finally {
      setBusy(false);
    }
  };

  if (selectedGroup) {
    const members = data.groupMembers.filter((m) => m.groupId === selectedGroup.id);
    const nameMap = new Map<string, string>();
    for (const m of members) {
      const key = m.userId ?? m.id;
      nameMap.set(key, m.displayName);
    }
    nameMap.set(data.currentUserId, data.currentUserName);

    const groupEntries = data.ledgerEntries.filter((e) => e.groupId === selectedGroup.id);
    const displayCurrency =
      selectedGroup.groupMode === 'trip' && selectedGroup.tripCurrency
        ? selectedGroup.tripCurrency
        : data.homeCurrency;
    const balances = computeConvertedNetBalances(groupEntries, displayCurrency);
    const groupLinks = data.balanceLinks.filter((l) => l.groupId === selectedGroup.id);
    const groupRecurring = data.recurringRules.filter((r) => r.groupId === selectedGroup.id);
    let transfers: ReturnType<typeof simplifyDebts> = [];
    try {
      transfers = simplifyDebts(balances);
    } catch {
      transfers = [];
    }
    const resolvedExpenses = resolveEffectiveExpenses(groupEntries)
      .filter((r) => !r.isDeleted)
      .reverse();
    const totalGroupSpendMinor = resolvedExpenses.reduce(
      (acc, r) => acc + r.effectiveEntry.amountMinor,
      0
    );

    return (
      <View style={styles.root} testID="group-detail-screen">
        <ScreenHeader
          title={selectedGroup.name}
          subtitle={`${members.length} members • ${groupModeLabel(data.locale, selectedGroup.groupMode)}${
            selectedGroup.groupMode === 'trip' && selectedGroup.tripCurrency
              ? ` (${selectedGroup.tripCurrency})`
              : ''
          }${selectedGroup.archivedAt ? ' • Archived' : ''}`}
          onBack={() => onSelectGroup(null)}
        />
        <ScrollView contentContainerStyle={styles.container}>
          <Card testID="group-mode-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t(data.locale, 'groupModeTitle')}
            </Text>
            <View style={styles.chipRow}>
              {GROUP_MODES.map((m) => (
                <Chip
                  key={m.id}
                  label={t(data.locale, m.key)}
                  selected={selectedGroup.groupMode === m.id}
                  testID={`group-mode-${m.id}`}
                  onPress={() => {
                    const nextCur =
                      m.id === 'trip'
                        ? detailTripCurrency.trim().toUpperCase() ||
                          selectedGroup.tripCurrency ||
                          data.homeCurrency
                        : null;
                    void onUpdateGroupMode(selectedGroup.id, m.id, nextCur);
                  }}
                />
              ))}
            </View>
            {selectedGroup.groupMode === 'trip' ? (
              <View style={styles.inlineForm}>
                <Input
                  label="Trip Currency (ISO)"
                  value={detailTripCurrency || selectedGroup.tripCurrency || data.homeCurrency}
                  onChangeText={setDetailTripCurrency}
                  placeholder="EUR"
                  testID="group-trip-currency-input"
                />
                <Button
                  label="Apply Trip Currency"
                  variant="secondary"
                  testID="group-trip-currency-apply-btn"
                  onPress={() => {
                    const clean =
                      detailTripCurrency.trim().toUpperCase() ||
                      selectedGroup.tripCurrency ||
                      data.homeCurrency;
                    void onUpdateGroupMode(selectedGroup.id, 'trip', clean);
                  }}
                />
                <ListItem
                  title={`Trip Spend Summary (${displayCurrency})`}
                  subtitle={`${resolvedExpenses.length} expense(s)`}
                  testID="group-trip-summary"
                  right={<Amount amountMinor={totalGroupSpendMinor} currency={displayCurrency} />}
                />
              </View>
            ) : null}
            {selectedGroup.groupMode === 'household' ? (
              <ListItem
                title="Household Utilities & Recurring"
                subtitle={`${groupRecurring.filter((r) => r.active).length} active recurring • ${resolvedExpenses.length} expense(s)`}
                testID="group-household-summary"
                right={<Amount amountMinor={totalGroupSpendMinor} currency={displayCurrency} />}
              />
            ) : null}
          </Card>

          <View style={styles.actionsRow}>
            <Button
              label="Add Expense"
              style={styles.flexBtn}
              icon={<Plus color={colors.onPrimary} size={18} />}
              testID="group-add-expense-btn"
              onPress={() =>
                onNavigate({ name: 'addExpense', defaultGroupId: selectedGroup.id })
              }
            />
            <Button
              label="Settle Up"
              variant="secondary"
              style={styles.flexBtn}
              testID="group-settle-up-btn"
              onPress={() => onNavigate({ name: 'settleUp', groupId: selectedGroup.id })}
            />
          </View>

          <Card testID="group-simplified-debts-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Simplified Debts</Text>
            {transfers.length === 0 ? (
              <Text style={[styles.muted, { color: colors.textMuted }]}>
                {`All settled up in ${displayCurrency}.`}
              </Text>
            ) : (
              transfers.map((tr, idx) => {
                const fromName = nameMap.get(tr.from) ?? t(data.locale, 'unknownMember');
                const toName = nameMap.get(tr.to) ?? t(data.locale, 'unknownMember');
                return (
                  <ListItem
                    key={`${tr.from}-${tr.to}-${idx}`}
                    title={`${fromName} pays ${toName}`}
                    subtitle="Tap to record settlement"
                    testID={`group-transfer-${idx}`}
                    right={
                      <Amount
                        amountMinor={tr.amountMinor}
                        currency={displayCurrency}
                        direction="neutral"
                      />
                    }
                    onPress={() =>
                      onNavigate({
                        name: 'settleUp',
                        groupId: selectedGroup.id,
                        fromId: tr.from,
                        toId: tr.to,
                        suggestedAmountMinor: tr.amountMinor,
                        currency: displayCurrency,
                      })
                    }
                  />
                );
              })
            )}
          </Card>

          <InviteCard
            group={selectedGroup}
            placeholders={members.filter((m) => !m.userId)}
            locale={data.locale}
            signedIn={Boolean(data.authEmail) && data.identityState !== 'other-account'}
          />

          <Card testID="group-members-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Members</Text>
            {members.map((m, idx) => {
              const key = m.userId ?? m.id;
              const bal = balances[key] ?? 0;
              return (
                <ListItem
                  key={m.id}
                  title={m.displayName}
                  subtitle={m.userId ? m.role : 'Placeholder member'}
                  left={<Avatar name={m.displayName} />}
                  testID={`group-member-item-${idx}`}
                  right={
                    <View style={styles.memberRight}>
                      <Amount
                        amountMinor={bal}
                        currency={displayCurrency}
                        direction={bal > 0 ? 'owed' : bal < 0 ? 'owe' : 'neutral'}
                        label={bal === 0 ? 'settled' : undefined}
                      />
                      {m.role !== 'owner' ? (
                        <Button
                          label="Remove"
                          variant="ghost"
                          testID={`group-remove-member-${idx}`}
                          onPress={() => void onRemoveMember(m.id)}
                        />
                      ) : null}
                    </View>
                  }
                />
              );
            })}
            <View style={styles.inlineForm}>
              <Input
                label="Add Member (or placeholder)"
                value={newMemberName}
                onChangeText={setNewMemberName}
                placeholder="e.g. Alex"
                testID="group-add-member-input"
              />
              <Button
                label="Add Member"
                variant="secondary"
                disabled={busy || !newMemberName.trim()}
                testID="group-add-member-btn"
                onPress={() => void handleAddMember()}
              />
            </View>
          </Card>

          <Card testID="group-expenses-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Group Expenses</Text>
            {resolvedExpenses.length === 0 ? (
              <Text style={[styles.muted, { color: colors.textMuted }]}>
                No expenses in this group yet.
              </Text>
            ) : (
              resolvedExpenses.map((res, idx) => (
                <ListItem
                  key={res.rootId}
                  title={res.effectiveEntry.description}
                  subtitle={`Split: ${res.effectiveEntry.splitType ?? 'equal'}${res.isDisputed ? ' • Disputed' : ''}`}
                  testID={`group-expense-item-${idx}`}
                  right={
                    <Amount
                      amountMinor={res.effectiveEntry.amountMinor}
                      currency={res.effectiveEntry.currency}
                    />
                  }
                  onPress={() => onNavigate({ name: 'expenseDetail', rootEntryId: res.rootId })}
                />
              ))
            )}
          </Card>

          <Card testID="group-balance-links-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t(data.locale, 'balanceLinksTitle')}
            </Text>
            <Button
              label={t(data.locale, 'readonlyLinkBtn')}
              variant="secondary"
              disabled={busy}
              testID="group-create-link-btn"
              onPress={() => {
                const summary = transfers.map((tr) => ({
                  fromName: nameMap.get(tr.from) ?? t(data.locale, 'unknownMember'),
                  toName: nameMap.get(tr.to) ?? t(data.locale, 'unknownMember'),
                  amountMinor: tr.amountMinor,
                }));
                void onCreateBalanceLink({
                  groupId: selectedGroup.id,
                  title: selectedGroup.name,
                  currency: displayCurrency,
                  summary,
                });
              }}
            />
            {groupLinks.map((lnk, idx) => (
              <ListItem
                key={lnk.id}
                title={`https://divitap.app/s/${lnk.shareToken}`}
                subtitle={lnk.revokedAtMs ? 'Revoked' : 'Read-only active'}
                testID={`balance-link-item-${idx}`}
                right={
                  !lnk.revokedAtMs ? (
                    <Button
                      label={t(data.locale, 'readonlyLinkRevokeBtn')}
                      variant="ghost"
                      testID={`balance-link-revoke-${idx}`}
                      onPress={() => void onRevokeBalanceLink(lnk.id)}
                    />
                  ) : undefined
                }
              />
            ))}
          </Card>

          <Card testID="group-recurring-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t(data.locale, 'recurringRulesTitle')}
            </Text>
            {groupRecurring.length === 0 ? (
              <Text style={[styles.muted, { color: colors.textMuted }]}>
                No recurring rules for this group yet.
              </Text>
            ) : (
              groupRecurring.map((rule, idx) => (
                <View key={rule.id} style={styles.recurringRow} testID={`group-recurring-item-${idx}`}>
                  <Toggle
                    label={`${rule.description} (${rule.frequency})`}
                    description={`${rule.currency} ${formatMinorPlain(rule.amountMinor, rule.currency)}`}
                    value={rule.active}
                    testID={`group-recurring-toggle-${idx}`}
                    onValueChange={(next) => void onToggleRecurringRule(rule.id, next)}
                  />
                </View>
              ))
            )}
            <View style={styles.inlineForm}>
              <Button
                label={t(data.locale, 'runDueRecurringBtn')}
                variant="secondary"
                disabled={busy}
                testID="group-run-recurring-btn"
                onPress={() => void onRunDueRecurring()}
              />
            </View>
          </Card>

          <Card testID="group-splitwise-import-card">
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t(data.locale, 'splitwiseImportTitle')}
            </Text>
            <Input
              label="Splitwise CSV"
              value={csvText}
              onChangeText={setCsvText}
              placeholder="Date,Description,Category,Cost,Currency,You,Sam"
              multiline
              numberOfLines={4}
              testID="splitwise-csv-input"
            />
            <View style={styles.actionsRow}>
              <Button
                label={t(data.locale, 'splitwiseLoadSampleBtn')}
                variant="secondary"
                style={styles.flexBtn}
                testID="splitwise-load-sample-btn"
                onPress={() => {
                  setCsvText(SAMPLE_SPLITWISE_CSV);
                  setImportStatus(null);
                }}
              />
              <Button
                label={t(data.locale, 'splitwiseImportBtn')}
                style={styles.flexBtn}
                disabled={busy || !csvText.trim()}
                testID="splitwise-import-btn"
                onPress={async () => {
                  setBusy(true);
                  try {
                    const res = await onImportSplitwiseCsv(selectedGroup.id, csvText);
                    setImportStatus(
                      `Imported ${res.imported} expense(s)${
                        res.warnings.length > 0 ? ` (${res.warnings.length} warning)` : ''
                      }.`
                    );
                    if (res.imported > 0) setCsvText('');
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </View>
            {importStatus ? (
              <Text style={[styles.muted, { color: colors.positive }]} testID="splitwise-import-status">
                {importStatus}
              </Text>
            ) : null}
          </Card>

          {!selectedGroup.archivedAt ? (
            <Button
              label="Archive Group"
              variant="ghost"
              testID="archive-group-btn"
              onPress={() => {
                void onArchiveGroup(selectedGroup.id);
                onSelectGroup(null);
              }}
            />
          ) : null}
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container} testID="groups-screen">
      <PageTitle
        title={t(data.locale, 'navGroups')}
        badge={data.groups.length > 0 ? `${data.groups.length} ${data.groups.length === 1 ? 'group' : 'groups'}` : undefined}
        testID="groups-count-badge"
      />

      <JoinCard
        locale={data.locale}
        signedIn={Boolean(data.authEmail) && data.identityState !== 'other-account'}
        initialCode={joinCode}
        onJoined={onJoined}
      />

      <Card testID="create-group-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>New Shared Group</Text>
        <Input
          label="Group Name"
          value={groupName}
          onChangeText={setGroupName}
          placeholder="e.g. Montreal Trip"
          testID="group-name-input"
        />
        <Input
          label="Initial Members (comma-separated)"
          value={initialMembers}
          onChangeText={setInitialMembers}
          placeholder="e.g. Sam, Maya"
          testID="group-members-input"
        />
        <Text style={[styles.muted, { color: colors.textMuted }]}>
          {t(data.locale, 'groupModeTitle')}
        </Text>
        <View style={styles.chipRow}>
          {GROUP_MODES.map((m) => (
            <Chip
              key={m.id}
              label={t(data.locale, m.key)}
              selected={newGroupMode === m.id}
              testID={`create-group-mode-${m.id}`}
              onPress={() => setNewGroupMode(m.id)}
            />
          ))}
        </View>
        {newGroupMode === 'trip' ? (
          <Input
            label="Trip Currency (ISO)"
            value={newTripCurrency}
            onChangeText={setNewTripCurrency}
            placeholder="EUR"
            testID="create-group-trip-currency-input"
          />
        ) : null}
        <Button
          label="Create Group"
          disabled={busy || !groupName.trim()}
          icon={<Users color={colors.onPrimary} size={18} />}
          testID="create-group-btn"
          onPress={() => void handleCreate()}
        />
      </Card>

      {data.groups.length === 0 ? (
        <Card>
          <EmptyState
            title="No groups yet"
            description="Create a group for trips, households, or shared bills."
            testID="groups-empty-state"
          />
        </Card>
      ) : (
        <Card testID="groups-list-card">
          {data.groups.map((g, idx) => {
            const count = data.groupMembers.filter((m) => m.groupId === g.id).length;
            const entries = data.ledgerEntries.filter((e) => e.groupId === g.id);
            const cur = g.groupMode === 'trip' && g.tripCurrency ? g.tripCurrency : data.homeCurrency;
            const myBal = computeConvertedNetBalances(entries, cur)[data.currentUserId] ?? 0;
            return (
              <ListItem
                key={g.id}
                title={g.name}
                subtitle={`${count} members • ${groupModeLabel(data.locale, g.groupMode)}${
                  g.groupMode === 'trip' && g.tripCurrency ? ` (${g.tripCurrency})` : ''
                }${g.archivedAt ? ' • Archived' : ''}`}
                left={<Avatar name={g.name} />}
                testID={`group-item-${idx}`}
                right={
                  <Amount
                    amountMinor={myBal}
                    currency={cur}
                    direction={myBal > 0 ? 'owed' : myBal < 0 ? 'owe' : 'neutral'}
                    label={myBal === 0 ? 'settled' : undefined}
                  />
                }
                onPress={() => onSelectGroup(g.id)}
              />
            );
          })}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  screenTitle: {
    fontSize: tokens.typography.sizes.display,
    fontWeight: tokens.typography.weights.bold,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.sm,
  },
  muted: {
    fontSize: tokens.typography.sizes.body,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    marginVertical: tokens.spacing.xs,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
  inlineForm: {
    marginTop: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  recurringRow: {
    marginBottom: tokens.spacing.xs,
  },
  memberRight: {
    alignItems: 'flex-end',
    gap: tokens.spacing.xs,
  },
});
