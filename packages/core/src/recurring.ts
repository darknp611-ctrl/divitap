import type { SplitShare, SplitType } from './splits';

export type RecurrenceFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface RecurringRule {
  readonly id: string;
  readonly groupId?: string | null;
  readonly friendLinkId?: string | null;
  readonly description: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly splitType: SplitType;
  readonly payerId: string;
  readonly participantIds: readonly string[];
  readonly frequency: RecurrenceFrequency;
  readonly nextDueMs: number;
  readonly active: boolean;
  readonly createdBy: string;
  readonly lastGeneratedMs?: number | null;
  /** Exact shares of an uneven split. Null on equal splits and on rules made before shares were kept. */
  readonly shares?: readonly SplitShare[] | null;
  /** Day of the month the rule started on, so a rule from the 31st returns to the 31st after February. */
  readonly anchorDay?: number | null;
  /** The rate of the first expense, for a foreign-currency rule. */
  readonly exchangeRateMicros?: number | null;
  readonly baseCurrency?: string | null;
}

export interface DueRecurringInstance {
  readonly ruleId: string;
  readonly idempotencyKey: string;
  readonly dueAtMs: number;
  readonly groupId: string | null;
  readonly friendLinkId: string | null;
  readonly description: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly splitType: SplitType;
  readonly payerId: string;
  readonly participantIds: readonly string[];
  readonly createdBy: string;
  readonly shares: readonly SplitShare[] | null;
  readonly exchangeRateMicros: number | null;
  readonly baseCurrency: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeNextDueMs(fromMs: number, frequency: RecurrenceFrequency, anchorDay?: number | null): number {
  if (frequency === 'weekly') return fromMs + 7 * DAY_MS;
  if (frequency === 'biweekly') return fromMs + 14 * DAY_MS;

  const d = new Date(fromMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = anchorDay ?? d.getUTCDate();
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const second = d.getUTCSeconds();

  const targetMonth = frequency === 'monthly' ? month + 1 : month;
  const targetYear = frequency === 'yearly' ? year + 1 : year + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInMonth);

  return Date.UTC(targetYear, normalizedMonth, clampedDay, hour, minute, second);
}

/**
 * Advances active recurring rules up to `nowMs`, emitting deterministic idempotent
 * due instances (capped per rule per catch-up cycle at 24 instances to avoid runaway loops).
 */
export function generateDueRecurringInstances(
  rules: readonly RecurringRule[],
  nowMs: number
): {
  readonly dueInstances: DueRecurringInstance[];
  readonly updatedRules: RecurringRule[];
} {
  const dueInstances: DueRecurringInstance[] = [];
  const updatedRules: RecurringRule[] = [];

  for (const rule of rules) {
    if (!rule.active || rule.nextDueMs > nowMs) {
      updatedRules.push(rule);
      continue;
    }

    let cursor = rule.nextDueMs;
    let lastGen = rule.lastGeneratedMs ?? null;
    let count = 0;

    while (cursor <= nowMs && count < 24) {
      const isoDate = new Date(cursor).toISOString().slice(0, 10);
      dueInstances.push({
        ruleId: rule.id,
        idempotencyKey: `recurring:${rule.id}:${isoDate}`,
        dueAtMs: cursor,
        groupId: rule.groupId ?? null,
        friendLinkId: rule.friendLinkId ?? null,
        description: rule.description,
        amountMinor: rule.amountMinor,
        currency: rule.currency,
        splitType: rule.splitType,
        payerId: rule.payerId,
        participantIds: rule.participantIds,
        createdBy: rule.createdBy,
        shares: rule.shares ?? null,
        exchangeRateMicros: rule.exchangeRateMicros ?? null,
        baseCurrency: rule.baseCurrency ?? null,
      });
      lastGen = cursor;
      cursor = computeNextDueMs(cursor, rule.frequency, rule.anchorDay);
      count += 1;
    }

    updatedRules.push({
      ...rule,
      nextDueMs: cursor,
      lastGeneratedMs: lastGen,
    });
  }

  return { dueInstances, updatedRules };
}
