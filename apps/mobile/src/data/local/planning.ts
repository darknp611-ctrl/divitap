import { DEFAULT_EXCHANGE_RATE_MICROS, generateDueRecurringInstances, resolveParticipant, splitEqual, upsertMerchantRule, type BudgetRule, type LedgerEntry, type MerchantRule, type RecurringRule, type SuggestedDecision } from '@divitap/core';
import { createUuidV4 } from '../../utils/formatting';
import { getLocalIdentity } from './identity';
import { appendLocalLedgerEntry } from './ledger';
import { getLocalDb } from './schema';

export async function listLocalBudgets(): Promise<BudgetRule[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    space_id: string;
    category: string;
    limit_minor: number;
    currency: string;
    month_key: string | null;
  }>(`SELECT * FROM local_budgets ORDER BY category ASC`);
  return rows.map((r) => ({
    id: r.id,
    spaceId: r.space_id,
    category: r.category,
    limitMinor: r.limit_minor,
    currency: r.currency,
    monthKey: r.month_key,
  }));
}

export async function upsertLocalBudget(budget: Omit<BudgetRule, 'id'> & { id?: string }): Promise<BudgetRule> {
  const db = await getLocalDb();
  const record: BudgetRule = {
    id: budget.id ?? createUuidV4(),
    spaceId: budget.spaceId,
    category: budget.category.trim() || 'ALL',
    limitMinor: budget.limitMinor,
    currency: budget.currency.trim().toUpperCase(),
    monthKey: budget.monthKey ?? null,
  };
  await db.runAsync(
    `INSERT INTO local_budgets (id, space_id, category, limit_minor, currency, month_key)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET limit_minor = excluded.limit_minor, category = excluded.category,
       currency = excluded.currency, month_key = excluded.month_key`,
    [record.id, record.spaceId, record.category, record.limitMinor, record.currency, record.monthKey ?? null]
  );
  return record;
}

export async function deleteLocalBudget(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`DELETE FROM local_budgets WHERE id = ?`, [id]);
}

export async function listLocalRecurringRules(): Promise<RecurringRule[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    group_id: string | null;
    friend_link_id: string | null;
    description: string;
    amount_minor: number;
    currency: string;
    split_type: RecurringRule['splitType'];
    payer_id: string;
    participant_ids_json: string;
    frequency: RecurringRule['frequency'];
    next_due_ms: number;
    active: number;
    created_by: string;
    last_generated_ms: number | null;
    shares_json: string | null;
    anchor_day: number | null;
    exchange_rate_micros: number | null;
    base_currency: string | null;
  }>(`SELECT * FROM local_recurring_rules ORDER BY next_due_ms ASC`);
  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    friendLinkId: r.friend_link_id,
    description: r.description,
    amountMinor: r.amount_minor,
    currency: r.currency,
    splitType: r.split_type,
    payerId: r.payer_id,
    participantIds: JSON.parse(r.participant_ids_json) as string[],
    frequency: r.frequency,
    nextDueMs: r.next_due_ms,
    active: r.active === 1,
    createdBy: r.created_by,
    lastGeneratedMs: r.last_generated_ms,
    shares: r.shares_json ? (JSON.parse(r.shares_json) as RecurringRule['shares']) : null,
    anchorDay: r.anchor_day,
    exchangeRateMicros: r.exchange_rate_micros,
    baseCurrency: r.base_currency,
  }));
}

export async function createLocalRecurringRule(
  rule: Omit<RecurringRule, 'id'>
): Promise<RecurringRule> {
  const db = await getLocalDb();
  const record: RecurringRule = { ...rule, id: createUuidV4() };
  await db.runAsync(
    `INSERT INTO local_recurring_rules (
      id, group_id, friend_link_id, description, amount_minor, currency, split_type,
      payer_id, participant_ids_json, frequency, next_due_ms, active, created_by, last_generated_ms,
      shares_json, anchor_day, exchange_rate_micros, base_currency
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.groupId ?? null,
      record.friendLinkId ?? null,
      record.description,
      record.amountMinor,
      record.currency,
      record.splitType,
      record.payerId,
      JSON.stringify(record.participantIds),
      record.frequency,
      record.nextDueMs,
      record.active ? 1 : 0,
      record.createdBy,
      record.lastGeneratedMs ?? null,
      record.shares ? JSON.stringify(record.shares) : null,
      record.anchorDay ?? null,
      record.exchangeRateMicros ?? null,
      record.baseCurrency ?? null,
    ]
  );
  return record;
}

export async function toggleLocalRecurringRule(id: string, active: boolean): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE local_recurring_rules SET active = ? WHERE id = ?`, [active ? 1 : 0, id]);
}

export async function runDueRecurringRules(nowMs = Date.now()): Promise<number> {
  const rules = await listLocalRecurringRules();
  const { dueInstances, updatedRules } = generateDueRecurringInstances(rules, nowMs);
  if (dueInstances.length === 0) return 0;

  const db = await getLocalDb();
  const alias = await getLocalIdentity();
  for (const due of dueInstances) {
    const entry: LedgerEntry = {
      id: createUuidV4(),
      idempotencyKey: due.idempotencyKey,
      kind: 'EXPENSE',
      groupId: due.groupId,
      friendLinkId: due.friendLinkId,
      createdBy: resolveParticipant(due.createdBy, alias),
      amountMinor: due.amountMinor,
      currency: due.currency,
      exchangeRateMicros: due.exchangeRateMicros ?? DEFAULT_EXCHANGE_RATE_MICROS,
      baseCurrency: due.baseCurrency,
      recurringRuleId: due.ruleId,
      splitType: due.shares ? due.splitType : 'equal',
      payers: [{ participantId: resolveParticipant(due.payerId, alias), paidMinor: due.amountMinor }],
      splits: due.shares
        ? due.shares.map((s) => ({ ...s, participantId: resolveParticipant(s.participantId, alias) }))
        : splitEqual(
            due.amountMinor,
            due.participantIds.map((id) => resolveParticipant(id, alias))
          ),
      description: `${due.description} (Recurring)`,
      version: 1,
      createdAtMs: due.dueAtMs,
    };
    await appendLocalLedgerEntry(entry);
  }
  for (const r of updatedRules) {
    await db.runAsync(
      `UPDATE local_recurring_rules SET next_due_ms = ?, last_generated_ms = ? WHERE id = ?`,
      [r.nextDueMs, r.lastGeneratedMs ?? null, r.id]
    );
  }
  return dueInstances.length;
}

export async function listLocalMerchantRules(): Promise<MerchantRule[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    normalized_merchant: string;
    category: string;
    default_decision: SuggestedDecision;
    target_group_id: string | null;
    hit_count: number;
    updated_at_ms: number;
  }>(`SELECT * FROM local_merchant_rules ORDER BY hit_count DESC, updated_at_ms DESC`);
  return rows.map((r) => ({
    id: r.id,
    normalizedMerchant: r.normalized_merchant,
    category: r.category,
    defaultDecision: r.default_decision,
    targetGroupId: r.target_group_id,
    hitCount: r.hit_count,
    updatedAtMs: r.updated_at_ms,
  }));
}

export async function learnLocalMerchantRule(params: {
  merchant: string;
  /** Leave out when sharing: the learned category is kept. */
  category?: string;
  defaultDecision: SuggestedDecision;
  targetGroupId?: string | null;
}): Promise<MerchantRule[]> {
  const current = await listLocalMerchantRules();
  const next = upsertMerchantRule(current, {
    id: createUuidV4(),
    merchant: params.merchant,
    category: params.category,
    defaultDecision: params.defaultDecision,
    targetGroupId: params.targetGroupId ?? null,
    nowMs: Date.now(),
  });
  const db = await getLocalDb();
  for (const rule of next) {
    await db.runAsync(
      `INSERT INTO local_merchant_rules (
        id, normalized_merchant, category, default_decision, target_group_id, hit_count, updated_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(normalized_merchant) DO UPDATE SET
        category = excluded.category,
        default_decision = excluded.default_decision,
        target_group_id = excluded.target_group_id,
        hit_count = excluded.hit_count,
        updated_at_ms = excluded.updated_at_ms`,
      [
        rule.id,
        rule.normalizedMerchant,
        rule.category,
        rule.defaultDecision,
        rule.targetGroupId ?? null,
        rule.hitCount,
        rule.updatedAtMs,
      ]
    );
  }
  return next;
}
