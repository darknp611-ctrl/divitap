import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Flag, Pencil, SendHorizontal } from 'lucide-react-native';
import { localDay, resolveRoot, type LedgerEntry } from '@divitap/core';
import { LetterAvatar } from '../components/LetterAvatar';
import { Amount, Button, compactText, tokens, useTheme } from '@divitap/ui';
import { t, useT, type TranslationKey } from '../i18n';
import { ScreenHeader } from '../components/ScreenHeader';
import type { AppDataSnapshot, Route } from '../types/navigation';
import { createUuidV4, formatMinorPlain } from '../utils/formatting';
import { withAlpha } from '../utils/color';
import { confirmDestructive } from '../utils/confirm';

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
  const tr = useT();
  const { colors } = useTheme();
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);

  const resolved = resolveRoot(data.ledgerEntries, rootEntryId);

  // Splits hold participant ids: a member's account id (or member id) or a friend id.
  const nameOf = (participantId: string): string => {
    if (participantId === data.currentUserId) return tr('uiYou');
    const member = data.groupMembers.find((m) => (m.userId ?? m.id) === participantId || m.id === participantId);
    if (member) return member.displayName;
    const former = data.formerMembers.find((m) => (m.userId ?? m.id) === participantId || m.id === participantId);
    if (former) return former.displayName;
    const friend = data.friends.find((f) => f.id === participantId || f.friendUserId === participantId);
    return friend?.displayName ?? t(data.locale, 'unknownMember');
  };

  const history = data.ledgerEntries.filter(
    (e) => e.id === rootEntryId || e.targetEntryId === rootEntryId
  );

  if (!resolved) {
    return (
      <View style={styles.root} testID="expense-detail-screen">
        <ScreenHeader title={tr('uiExpenseNotFound')} onBack={onBack} />
      </View>
    );
  }

  const effective = resolved.effectiveEntry;
  const isPayment = effective.kind === 'SETTLEMENT';
  const w = (key: Parameters<typeof t>[1]) => t(data.locale, key);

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
  const when = localDay(rootEntry.createdAtMs);
  const groupLabel = effective.groupId
    ? tr('ui0Group', data.groups.find((g) => g.id === effective.groupId)?.name ?? tr('bentoGroup'))
    : tr('uiDirect11');
  const payerIds = new Set(effective.payers.map((p) => p.participantId));
  const firstPayer = effective.payers[0]?.participantId;
  const payerName = firstPayer ? nameOf(firstPayer) : '—';
  const splitLabel = tr(SPLIT_LABELS[effective.splitType ?? 'equal'] ?? 'uiEqual');
  const status = `${resolved.isDeleted ? tr('uiDeleted') : tr('uiActive')}${resolved.isDisputed ? ` • ${tr('uiDisputed')}` : ''}`;

  const comments = history.filter((h) => h.kind === 'COMMENT');

  const roleText = (participantId: string): string => {
    if (payerIds.has(participantId)) return tr('roleCovered');
    if (!firstPayer) return '';
    if (participantId === data.currentUserId) return tr('uiYouOwe0', payerName);
    return firstPayer === data.currentUserId ? tr('roleOwesYou') : tr('roleOwes', payerName);
  };

  const InfoBox = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
    <View style={[styles.infoBox, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}>
      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: accent ? colors.primary : colors.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );

  return (
    <View style={styles.root} testID="expense-detail-screen">
      <Pressable accessibilityRole="button" accessibilityLabel={tr('uiCloseExpense')} onPress={onBack} style={[styles.scrim, { backgroundColor: withAlpha(colors.background, 0.55) }]} testID="expense-detail-scrim" />
      <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.handle, { backgroundColor: withAlpha(colors.textMuted, 0.45) }]} />
      <ScreenHeader title={isPayment ? w('settleTag') : tr('uiExpense')} subtitle={status} onBack={onBack} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
        <View style={styles.topRow}>
          <View style={styles.flex}>
            <View style={styles.tagRow}>
              <View style={[styles.tag, { backgroundColor: colors.primaryContainer, borderColor: colors.primary }]}>
                <Text {...compactText} style={[styles.tagText, { color: colors.primary }]} numberOfLines={1}>
                  {isPayment ? w('settleTag') : effective.category ?? 'General'}
                </Text>
              </View>
              <Text style={[styles.meta, styles.flex, { color: colors.textMuted }]} numberOfLines={1}>
                {groupLabel}
              </Text>
            </View>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
              {effective.description}
            </Text>
          </View>
          <View style={styles.totalCol}>
            <Amount amountMinor={effective.amountMinor} currency={effective.currency} size="display" color={colors.primary} />
            <Text style={[styles.meta, { color: colors.textMuted }]}>{isPayment ? w('bentoAmount') : tr('uiTotalBill')}</Text>
          </View>
        </View>

        <View style={styles.infoGrid}>
          <InfoBox label={tr('uiAddedBy')} value={nameOf(rootEntry.createdBy)} />
          <InfoBox label={tr('uiWhen')} value={when} />
          {isPayment ? (
            <>
              <InfoBox label={w('settleWhoPaid')} value={payerName} accent />
              <InfoBox label={w('settleWhoReceived')} value={effective.splits[0] ? nameOf(effective.splits[0].participantId) : '—'} accent />
            </>
          ) : (
            <>
              <InfoBox label={tr('uiHowSplit')} value={splitLabel} accent />
              <InfoBox label={tr('uiPaidByFreq')} value={`${payerName} • ${effective.recurringRuleId ? tr('uiRecurring') : tr('recurringOneTime')}`} />
            </>
          )}
        </View>

        {isPayment ? null : (
        <View style={[styles.panel, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{tr('uiSplitBreakdown0', splitLabel)}</Text>
          {effective.splits.map((s, idx) => {
            const name = nameOf(s.participantId);
            const paid = effective.payers.find((p) => p.participantId === s.participantId)?.paidMinor;
            return (
              <View
                key={s.participantId}
                style={[styles.splitRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
                testID={`detail-split-${idx}`}
              >
                <LetterAvatar name={name} size={40} />
                <View style={styles.flex}>
                  <Text style={[styles.splitName, { color: colors.text }]} numberOfLines={1}>
                    {name}
                    {paid ? (
                      <Text style={[styles.paidNote, { color: colors.positive }]}>
                        {tr('uiPaid01', effective.currency, formatMinorPlain(paid, effective.currency))}
                      </Text>
                    ) : null}
                  </Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{roleText(s.participantId)}</Text>
                </View>
                <Amount amountMinor={s.shareMinor} currency={effective.currency} size="body" />
              </View>
            );
          })}
        </View>
        )}

        {!resolved.isDeleted ? (
          <View style={styles.quickRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                onNavigate(
                  isPayment
                    ? {
                        name: 'settleUp',
                        groupId: effective.groupId ?? undefined,
                        friendId: effective.friendLinkId ?? undefined,
                        fromId: firstPayer,
                        toId: effective.splits[0]?.participantId,
                        suggestedAmountMinor: effective.amountMinor,
                        currency: effective.currency,
                        editTarget: effective,
                      }
                    : { name: 'addExpense', editTarget: effective }
                )
              }
              style={[styles.quickBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
              testID="expense-edit-btn"
            >
              <Pencil color={colors.text} size={15} strokeWidth={2} />
              <Text style={[styles.quickText, { color: colors.text }]}>{tr('payEdit')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                void appendAction(
                  resolved.isDisputed ? 'DISPUTE_RESOLVE' : 'DISPUTE_OPEN',
                  resolved.isDisputed ? 'Dispute resolved' : 'Flagged for review'
                )
              }
              style={[styles.quickBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
              testID="expense-dispute-btn"
            >
              <Flag color={resolved.isDisputed ? colors.warning : colors.text} size={15} strokeWidth={2} />
              <Text style={[styles.quickText, { color: colors.text }]}>
                {resolved.isDisputed ? tr('payResolve') : tr('payDispute')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={[styles.panel, { backgroundColor: colors.surfaceLow, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{tr('uiComments0', comments.length > 0 ? ` (${comments.length})` : '')}</Text>
          {comments.map((c, idx) => (
            <View key={c.id} style={styles.commentRow} testID={`expense-comment-${idx}`}>
              <Text style={[styles.commentAuthor, { color: colors.primary }]}>{nameOf(c.createdBy)}</Text>
              <Text style={[styles.commentText, { color: colors.text }]}>{c.description}</Text>
            </View>
          ))}
          <View style={[styles.commentBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
            <TextInput
              value={commentText}
              onChangeText={setCommentText}
              placeholder={tr('uiAddAComment')}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={tr('uiAddComment')}
              style={[styles.commentInput, { color: colors.text }]}
              testID="expense-comment-input"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr('uiPostComment')}
              disabled={busy || !commentText.trim()}
              onPress={() => void appendAction('COMMENT', commentText.trim())}
              style={[styles.sendBtn, { backgroundColor: commentText.trim() ? colors.primaryFill : colors.border }]}
              hitSlop={8}
              testID="expense-comment-btn"
            >
              <SendHorizontal color={colors.onPrimary} size={16} strokeWidth={2} />
            </Pressable>
          </View>
        </View>

        <View style={styles.actionsRow}>
          {!resolved.isDeleted ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                isPayment
                  ? confirmDestructive(data.locale, w('payUndoAsk'), w('payUndoBody'), w('payUndo'), () => void appendAction('DELETE', `Undone: ${effective.description}`))
                  : confirmDestructive(data.locale, tr('expenseDeleteAsk'), tr('expenseDeleteBody'), tr('uiDelete'), () =>
                      void appendAction('DELETE', `Deleted: ${effective.description}`)
                    )
              }
              style={[styles.deleteBtn, { borderColor: colors.negative }]}
              testID="expense-delete-btn"
            >
              <Text style={[styles.deleteText, { color: colors.negative }]}>{isPayment ? w('payUndo') : tr('uiDelete')}</Text>
            </Pressable>
          ) : null}
          <Button label={tr('uiDone')} style={styles.flex} onPress={onBack} testID="expense-done-btn" />
        </View>
      </ScrollView>
      </View>
    </View>
  );
}

const SPLIT_LABELS: Record<string, TranslationKey> = {
  equal: 'uiEqual',
  exact: 'uiExact',
  percent: 'uiPercent',
  shares: 'uiShares',
  adjustment: 'uiAdjust',
  manual_itemized: 'uiItemized',
};

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { flex: 1 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 10 },
  scroll: { flexGrow: 0 },
  sheet: { maxHeight: '88%', width: '100%', maxWidth: 720, alignSelf: 'center', borderTopLeftRadius: tokens.radius.sheet, borderTopRightRadius: tokens.radius.sheet, borderWidth: 1, borderBottomWidth: 0, overflow: 'hidden' },
  flex: { flex: 1 },
  container: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.xs,
    paddingBottom: tokens.spacing.xl,
    gap: tokens.spacing.sm + tokens.spacing.xs,
  },
  panel: {
    borderWidth: 1,
    borderRadius: tokens.radius.lg,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm + tokens.spacing.xs,
  },
  quickRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.xs + 2,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
  },
  quickText: {
    fontSize: tokens.typography.sizes.body - 1,
    fontWeight: tokens.typography.weights.semibold,
  },
  commentRow: {
    paddingVertical: tokens.spacing.xs,
    gap: 2,
  },
  commentAuthor: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  commentText: {
    fontSize: tokens.typography.sizes.body - 1,
  },
  commentBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingLeft: tokens.spacing.md,
    paddingRight: tokens.spacing.xs,
    marginTop: tokens.spacing.xs,
  },
  commentInput: {
    flex: 1,
    fontSize: tokens.typography.sizes.body - 1,
    paddingVertical: tokens.spacing.sm,
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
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
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: tokens.spacing.sm + 2,
    gap: 2,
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
    gap: tokens.spacing.sm + tokens.spacing.xs,
    paddingVertical: tokens.spacing.sm + 2,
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
