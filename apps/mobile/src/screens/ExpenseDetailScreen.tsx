import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { resolveEffectiveExpenses, type LedgerEntry } from '@divitap/core';
import { Amount, Button, Card, Input, ListItem, tokens, useTheme } from '@divitap/ui';
import { t } from '../i18n';
import { ScreenHeader } from '../components/ScreenHeader';
import type { AppDataSnapshot, Route } from '../types/navigation';
import { createUuidV4 } from '../utils/formatting';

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

  return (
    <View style={styles.root} testID="expense-detail-screen">
      <ScreenHeader
        title={effective.description}
        subtitle={`${resolved.isDeleted ? 'Deleted' : 'Active'}${resolved.isDisputed ? ' • Disputed' : ''}`}
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={styles.container}>
        <Card>
          <View style={styles.topRow}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Current Amount</Text>
            <Amount
              amountMinor={effective.amountMinor}
              currency={effective.currency}
              size="title"
            />
          </View>
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            Split mode: {effective.splitType ?? 'equal'} • Version {effective.version}
          </Text>
          {effective.splits.map((s, idx) => (
            <ListItem
              key={s.participantId}
              title={nameOf(s.participantId)}
              testID={`detail-split-${idx}`}
              right={<Amount amountMinor={s.shareMinor} currency={effective.currency} />}
            />
          ))}
        </Card>

        {!resolved.isDeleted ? (
          <View style={styles.actionsRow}>
            <Button
              label="Edit (New Record)"
              variant="secondary"
              style={styles.flexBtn}
              testID="expense-edit-btn"
              onPress={() => onNavigate({ name: 'addExpense', editTarget: effective })}
            />
            <Button
              label={resolved.isDisputed ? 'Resolve Dispute' : 'Dispute'}
              variant="secondary"
              style={styles.flexBtn}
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

        {!resolved.isDeleted ? (
          <Button
            label="Delete Expense (Append-Only)"
            variant="ghost"
            disabled={busy}
            testID="expense-delete-btn"
            onPress={() => void appendAction('DELETE', `Deleted: ${effective.description}`)}
          />
        ) : null}

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Comments</Text>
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
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Append-Only Audit History ({history.length})
          </Text>
          {history.map((h, idx) => (
            <ListItem
              key={h.id}
              title={`${h.kind} (v${h.version})`}
              subtitle={h.description}
              testID={`expense-history-item-${idx}`}
              right={
                h.amountMinor > 0 ? (
                  <Amount amountMinor={h.amountMinor} currency={h.currency} />
                ) : undefined
              }
            />
          ))}
        </Card>
      </ScrollView>
    </View>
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.xs,
  },
  meta: {
    fontSize: tokens.typography.sizes.caption,
    marginBottom: tokens.spacing.sm,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
