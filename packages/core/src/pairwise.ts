import { convertAmountMinor, DEFAULT_EXCHANGE_RATE_MICROS } from './money';
import { activeSettlements, latestRates, resolveEffectiveExpenses, type LedgerEntry } from './ledger';

/** One expense or settlement that involves both you and one other person. */
export interface PairwiseItem {
  readonly rootId: string;
  readonly kind: 'EXPENSE' | 'SETTLEMENT';
  readonly description: string;
  readonly createdAtMs: number;
  readonly groupId: string | null;
  readonly amountMinor: number;
  readonly currency: string;
  /** Your share of the expense, in its own currency. */
  readonly myShareMinor: number;
  /** Their share of the expense, in its own currency. */
  readonly theirShareMinor: number;
  /** What this entry adds to "they owe you", in the target currency; negative means you owe them. Null: no rate known. */
  readonly deltaMinor: number | null;
}

export interface PairwiseLedger {
  readonly items: readonly PairwiseItem[];
  /** Positive: they owe you. Negative: you owe them. In the target currency. */
  readonly netMinor: number;
  /** Currencies still owed between you that are not in `netMinor`, because no rate is known. */
  readonly unconverted: readonly string[];
}

const paidBy = (e: LedgerEntry, ids: ReadonlySet<string>) =>
  e.payers.reduce((acc, p) => (ids.has(p.participantId) ? acc + p.paidMinor : acc), 0);
const shareOf = (e: LedgerEntry, ids: ReadonlySet<string>) =>
  e.splits.reduce((acc, s) => (ids.has(s.participantId) ? acc + s.shareMinor : acc), 0);

/** What this entry adds to "they owe you" in its own currency. Null when it does not involve both people. */
function rawBetween(e: LedgerEntry, myIds: ReadonlySet<string>, theirIds: ReadonlySet<string>): number | null {
  const myPaid = paidBy(e, myIds);
  const theirPaid = paidBy(e, theirIds);
  const myShare = shareOf(e, myIds);
  const theirShare = shareOf(e, theirIds);
  if ((myPaid <= 0 && myShare <= 0) || (theirPaid <= 0 && theirShare <= 0)) return null;
  const totalPaid = e.payers.reduce((acc, p) => acc + p.paidMinor, 0);
  if (totalPaid <= 0) return null;
  return Math.round((theirShare * myPaid - myShare * theirPaid) / totalPaid);
}

/**
 * Everything between you and one person, across direct 1:1 entries and every group you share.
 * `myIds` and `theirIds` list every participant id each person appears under (account id, member id, friend id).
 * Each payer is owed by every participant in proportion to what that payer paid, so with one payer the
 * result is exact; with several payers it is rounded to the nearest minor unit per entry.
 */
export function computePairwiseLedger(
  entries: readonly LedgerEntry[],
  myIds: ReadonlySet<string>,
  theirIds: ReadonlySet<string>,
  targetCurrency: string
): PairwiseLedger {
  const target = targetCurrency.trim().toUpperCase();
  const rates = latestRates(entries, target);
  const items: PairwiseItem[] = [];
  const rawByCurrency = new Map<string, number>();

  const consider = (e: LedgerEntry, rootId: string, kind: PairwiseItem['kind']) => {
    const raw = rawBetween(e, myIds, theirIds);
    if (raw === null) return;

    const currency = e.currency.trim().toUpperCase();
    rawByCurrency.set(currency, (rawByCurrency.get(currency) ?? 0) + raw);
    const rate = rates.get(currency);

    items.push({
      rootId,
      kind,
      description: e.description,
      createdAtMs: e.createdAtMs,
      groupId: e.groupId ?? null,
      amountMinor: e.amountMinor,
      currency: e.currency,
      myShareMinor: shareOf(e, myIds),
      theirShareMinor: shareOf(e, theirIds),
      deltaMinor: rate === undefined ? null : convertAmountMinor(raw, rate, currency, target),
    });
  };

  for (const r of resolveEffectiveExpenses(entries)) {
    if (!r.isDeleted) consider(r.effectiveEntry, r.rootId, 'EXPENSE');
  }
  for (const e of activeSettlements(entries)) consider(e, e.id, 'SETTLEMENT');

  items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  // Net each currency first, so a debt settled in its own currency is exactly zero.
  let netMinor = 0;
  const unconverted: string[] = [];
  for (const [currency, raw] of rawByCurrency) {
    const rate = rates.get(currency);
    if (rate !== undefined) netMinor += convertAmountMinor(raw, rate, currency, target);
    else if (raw !== 0) unconverted.push(currency);
  }
  return { items, netMinor, unconverted };
}

/** An unsettled amount between two people in one place (a group, or direct) and one currency. Never converted. */
export interface OpenDebt {
  readonly groupId: string | null;
  readonly currency: string;
  /** Positive: they owe you. Negative: you owe them. */
  readonly theyOweMinor: number;
  /** The ids each person goes by in that place. */
  readonly myId: string;
  readonly theirId: string;
}

export function pairwiseOpenDebts(
  entries: readonly LedgerEntry[],
  myIds: ReadonlySet<string>,
  theirIds: ReadonlySet<string>
): OpenDebt[] {
  const open = new Map<string, OpenDebt>();
  const counted = [
    ...resolveEffectiveExpenses(entries).filter((r) => !r.isDeleted).map((r) => r.effectiveEntry),
    ...activeSettlements(entries),
  ];
  for (const e of counted) {
    const raw = rawBetween(e, myIds, theirIds);
    if (raw === null) continue;
    const ids = [...e.payers, ...e.splits].map((x) => x.participantId);
    const groupId = e.groupId ?? null;
    const currency = e.currency.trim().toUpperCase();
    const key = `${groupId ?? ''}|${currency}`;
    open.set(key, {
      groupId,
      currency,
      theyOweMinor: (open.get(key)?.theyOweMinor ?? 0) + raw,
      myId: ids.find((id) => myIds.has(id))!,
      theirId: ids.find((id) => theirIds.has(id))!,
    });
  }
  return [...open.values()].filter((d) => d.theyOweMinor !== 0);
}

/** One settlement per open debt, so every group and the direct balance end at exactly zero. */
export function settlementEntries(
  debts: readonly OpenDebt[],
  by: { readonly createdBy: string; readonly description: string; readonly nowMs: number; readonly newId: () => string }
): LedgerEntry[] {
  return debts.map((d) => {
    const id = by.newId();
    const amountMinor = Math.abs(d.theyOweMinor);
    const [from, to] = d.theyOweMinor > 0 ? [d.theirId, d.myId] : [d.myId, d.theirId];
    return {
      id,
      idempotencyKey: `settle-${id}`,
      kind: 'SETTLEMENT',
      groupId: d.groupId,
      friendLinkId: d.groupId ? null : d.theirId,
      createdBy: by.createdBy,
      amountMinor,
      currency: d.currency,
      exchangeRateMicros: DEFAULT_EXCHANGE_RATE_MICROS,
      baseCurrency: d.currency,
      splitType: 'exact',
      payers: [{ participantId: from, paidMinor: amountMinor }],
      splits: [{ participantId: to, shareMinor: amountMinor }],
      description: by.description,
      version: 1,
      createdAtMs: by.nowMs,
    };
  });
}

/** What is left between two people in each currency, over every place. Empty: nothing to settle. */
export function openTotals(debts: readonly OpenDebt[]): Array<{ readonly currency: string; readonly theyOweMinor: number }> {
  const net = new Map<string, number>();
  for (const d of debts) net.set(d.currency, (net.get(d.currency) ?? 0) + d.theyOweMinor);
  return [...net].filter(([, minor]) => minor !== 0).map(([currency, theyOweMinor]) => ({ currency, theyOweMinor }));
}
