import { isIncomeEntry, type PersonalEntryInput, type PersonalEntryKind } from './personal';
import { computeNextDueMs, type RecurrenceFrequency, type RecurringRule } from './recurring';

export interface MonthFlow {
  readonly monthKey: string;
  readonly earnedMinor: number;
  readonly spentMinor: number;
  /** Earned minus spent. */
  readonly netMinor: number;
}

export function monthFlows(entries: readonly PersonalEntryInput[], monthKeys: readonly string[], currency: string): MonthFlow[] {
  const cur = currency.trim().toUpperCase();
  return monthKeys.map((monthKey) => {
    let earnedMinor = 0;
    let spentMinor = 0;
    for (const e of entries) {
      if (e.monthKey !== monthKey || e.isMonthClosing || e.currency.trim().toUpperCase() !== cur) continue;
      if (isIncomeEntry(e)) earnedMinor += e.amountMinor;
      else spentMinor += e.amountMinor;
    }
    return { monthKey, earnedMinor, spentMinor, netMinor: earnedMinor - spentMinor };
  });
}

/** A personal payment or earning that repeats. Kept on the phone; never part of a group. */
export interface PersonalRecurring {
  readonly id: string;
  readonly spaceId: string;
  /** The entry it was switched on for. */
  readonly sourceEntryId: string;
  readonly kind: PersonalEntryKind;
  readonly category: string;
  readonly merchant: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly frequency: RecurrenceFrequency;
  readonly nextDueMs: number;
  readonly anchorDay: number;
}

/** The first date after `nowMs`, so switching on an old payment does not add all the ones since. */
export function dueAfter(fromMs: number, frequency: RecurrenceFrequency, nowMs: number): number {
  const anchorDay = new Date(fromMs).getUTCDate();
  let due = computeNextDueMs(fromMs, frequency, anchorDay);
  while (due <= nowMs) due = computeNextDueMs(due, frequency, anchorDay);
  return due;
}

export function personalRuleFor(
  entry: Pick<PersonalEntryInput, 'id' | 'idempotencyKey'>,
  rules: readonly PersonalRecurring[]
): PersonalRecurring | undefined {
  return rules.find((r) => r.sourceEntryId === entry.id || entry.idempotencyKey.startsWith(`recurring:${r.id}:`));
}

/** The shape the shared due-date runner and the subscription list work with. */
export function asRecurringRule(r: PersonalRecurring): RecurringRule {
  return {
    id: r.id,
    description: r.merchant,
    amountMinor: r.amountMinor,
    currency: r.currency,
    splitType: 'equal',
    payerId: '',
    participantIds: [],
    frequency: r.frequency,
    nextDueMs: r.nextDueMs,
    active: true,
    createdBy: '',
    anchorDay: r.anchorDay,
  };
}
