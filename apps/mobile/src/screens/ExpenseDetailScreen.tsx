import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { resolveEffectiveExpenses, type LedgerEntry } from '@divitap/core';
import { Amount, Button, Card, Input, ListItem, tokens, useTheme } from '@divitap/ui';
import { t } from '../i18n';
import { ScreenHeader } from '../components/ScreenHeader';
import type { AppDataSnapshot, Route } from '../types/navigation';
import { createUuidV4, formatMinorPlain } from '../utils/formatting';

export interface ExpenseDetailScreenProps {
  data: AppDataSnapshot;
  rootEntryId: string;
  onAppendEntry: (entry: LedgerEntry) => Promise<void>;
  onNavigate: (route: Route) => void;
  onBack: () => void;
}

export function ExpenseDetailScreen({
  data,
  rootEntryId,
  onAppendEntry,
  onNavigate,
  onBack,
}: ExpenseDetailScreenProps) {
  const { colors } = useTheme();
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);

  const resolved = resolveEffectiveExpenses(data.ledgerEntries).find(
    (r) => r.rootId === rootEntryId
  );

  // Splits hold participant ids: a member's account id (or member id) or a friend id.
  const nameOf = (participantId: string): string => {
    if (participantId === data.currentUserId) return 'You';
    const member = data.groupMembers.find((m) => (m.userId ?? m.id) === participantId || m.id === participantId);
    if (member) return member.displayName;
    const friend = data.friends.find((f) => f.id === participantId || f.friendUserId === participantId);
    return friend?.displayName ?? t(data.locale, 'unknownMember');
  };

  const history = data.ledgerEntries.filter(
    (e) => e.id === rootEntryId || e.targetEntryId === rootEntryId
  );

  if (!resolved) {
    return (
      <View style={styles.root} testID="expense-detail-screen">
        <ScreenHeader title="Expense Not Found" onBack={onBack} />
      </View>
    );
  }

  const effective = resolved.effectiveEntry;

  const appendAction = async (
    kind: 'DELETE' | 'DISPUTE_OPEN' | 'DISPUTE_RESOLVE' | 'COMMENT',
    note: string
  ) => {
    setBusy(true);
    try {
      const entry: LedgerEntry = {
        id: createUuidV4(),
        idempotencyKey: createUuidV4(),
        kind,
        targetEntryId: rootEntryId,
        groupId: effective.groupId ?? null,
        friendLinkId: effective.friendLinkId ?? null,
        createdBy: data.currentUserId,
        amountMinor: 0,
        currency: effective.currency,
        exchangeRateMicros: 1_000_000,
        splitType: effective.splitType ?? null,
        payers: [],
        splits: [],
        description: note,
        version: history.length + 1,
        createdAtMs: Date.now(),
      };
      await onAppendEntry(entry);
      if (kind === 'COMMENT') {
        setCommentText('');
      }
    } finally {
      setBusy(false);
    }
  };

  const rootEntry = history.find((h) => h.id === rootEntryId) ?? effective;
  const when = new Date(rootEntry.createdAtMs).toISOString().slice(0, 10);
  const groupLabel = effective.groupId
    ? `${data.groups.find((g) => g.id === effective.groupId)?.name ?? 'Group'} Group`
    : 'Direct 1:1';
  const payerIds = new Set(effective.payers.map((p) => p.participantId));
  const firstPayer = effective.payers[0]?.participantId;
  const payerName = firstPayer ? nameOf(firstPayer) : '—';
  const splitLabel = SPLIT_LABELS[effective.splitType ?? 'equal'] ?? 'Equal';
  const status = `${resolved.isDeleted ? 'Deleted' : 'Active'}${resolved.isDisputed ? ' • Disputed' : ''}`;

  const roleText = (participantId: string): string => {
    if (payerIds.has(participantId)) return 'Covered upfront';
    if (!firstPayer) return '';
    if (participantId === data.currentUserId) return `You owe ${payerName}`;
    return firstPayer === data.currentUserId ? 'Owes You' : `Owes ${payerName}`;
  };

  const InfoBox = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
    <View style={[styles.infoBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: accent ? colors.primaryFill : colors.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );

  return (
    <View style={styles.root} testID="expense-detail-screen">
      <ScreenHeader title="Expense" subtitle={status} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.topRow}>
          <View style={styles.flex}>
            <View style={styles.tagRow}>
              <View style={[styles.tag, { backgroundColor: colors.primarySoft, borderColor: colors.primaryFill }]}>
                <Text style={[styles.tagText, { color: colors.primaryFill }]} numberOfLines={1}>
                  {groupLabel}
                </Text>
              </View>
            </View>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
              {effective.description}
            </Text>
          </View>
          <View style={styles.totalCol}>
            <Amount amountMinor={effective.amountMinor} currency={effective.currency} size="title" color={colors.primaryFill} />
            <Text style={[styles.meta, { color: colors.textMuted }]}>Total Bill</Text>
          </View>
        </View>

        <View style={styles.infoGrid}>
          <InfoBox label="Added By" value={nameOf(rootEntry.createdBy)} />
          <InfoBox label="When" value={when} />
          <InfoBox label="How Split" value={splitLabel} accent />
          <InfoBox label="Paid By & Freq" value={`${payerName} • ${effective.recurringRuleId ? 'Recurring' : 'One-time'}`} />
        </View>

        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Split Breakdown ({splitLabel})</Text>
          {effective.splits.map((s, idx) => {
            const name = nameOf(s.participantId);
            const paid = effective.payers.find((p) => p.participantId === s.participantId)?.paidMinor;
            return (
              <View
                key={s.participantId}
                style={[styles.splitRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
                testID={`detail-split-${idx}`}
              >
                <View style={[styles.initial, { borderColor: colors.primaryFill }]}>
                  <Text style={[styles.initialText, { color: colors.primaryFill }]}>{name.charAt(0).toUpperCase()}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.splitName, { color: colors.text }]} numberOfLines={1}>
                    {name}
                    {paid ? (
                      <Text style={[styles.paidNote, { color: colors.positive }]}>
                        {`  (Paid ${effective.currency} ${formatMinorPlain(paid, effective.currency)})`}
                      </Text>
                    ) : null}
                  </Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{roleText(s.participantId)}</Text>
                </View>
                <Amount amountMinor={s.shareMinor} currency={effective.currency} size="body" />
              </View>
            );
          })}
        </Card>

        {!resolved.isDeleted ? (
          <View style={styles.actionsRow}>
            <Button
              label="Edit"
              variant="secondary"
              style={styles.flex}
              testID="expense-edit-btn"
              onPress={() => onNavigate({ name: 'addExpense', editTarget: effective })}
            />
            <Button
              label={resolved.isDisputed ? 'Resolve Dispute' : 'Dispute'}
              variant="secondary"
              style={styles.flex}
              disabled={busy}
              testID="expense-dispute-btn"
              onPress={() =>
                void appendAction(
                  resolved.isDisputed ? 'DISPUTE_RESOLVE' : 'DISPUTE_OPEN',
                  resolved.isDisputed ? 'Dispute resolved' : 'Flagged for review'
                )
              }
            />
          </View>
        ) : null}

        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Comments</Text>
          <Input
            label="Add Comment"
            value={commentText}
            onChangeText={setCommentText}
            placeholder="Ask a question or leave a note"
            testID="expense-comment-input"
          />
          <Button
            label="Post Comment"
            variant="secondary"
            disabled={busy || !commentText.trim()}
            testID="expense-comment-btn"
            onPress={() => void appendAction('COMMENT', commentText.trim())}
          />
        </Card>

        <Card testID="expense-history-card">
          <Text style={[styles.cardTitle, { color: colors.text }]}>History ({history.length})</Text>
          {history.map((h, idx) => (
            <ListItem
              key={h.id}
              title={`${h.kind} (v${h.version})`}
              subtitle={h.description}
              testID={`expense-history-item-${idx}`}
              right={h.amountMinor > 0 ? <Amount amountMinor={h.amountMinor} currency={h.currency} /> : undefined}
            />
          ))}
        </Card>

        <View style={styles.actionsRow}>
          {!resolved.isDeleted ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void appendAction('DELETE', `Deleted: ${effective.description}`)}
              style={[styles.deleteBtn, { borderColor: colors.negative }]}
              testID="expense-delete-btn"
            >
              <Text style={[styles.deleteText, { color: colors.negative }]}>Delete</Text>
            </Pressable>
          ) : null}
          <Button label="Done" style={styles.flex} onPress={onBack} testID="expense-done-btn" />
        </View>
      </ScrollView>
    </View>
  );
}

const SPLIT_LABELS: Record<string, string> = {
  equal: 'Equal',
  exact: 'Exact',
  percent: 'Percent',
  shares: 'Shares',
  adjustment: 'Adjust',
  manual_itemized: 'Itemized',
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  container: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.md,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    marginBottom: tokens.spacing.xs,
  },
  tag: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 2,
  },
  tagText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  title: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
  },
  totalCol: {
    alignItems: 'flex-end',
  },
  meta: {
    fontSize: tokens.typography.sizes.caption,
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  infoBox: {
    flexBasis: '45%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: tokens.radius.md,
    padding: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
  infoLabel: {
    fontSize: tokens.typography.sizes.caption,
  },
  infoValue: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  cardTitle: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.sm,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
  },
  initial: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  splitName: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  paidNote: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  deleteBtn: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
});
