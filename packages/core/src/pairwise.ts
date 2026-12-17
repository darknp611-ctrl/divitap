import { convertAmountMinor, DEFAULT_EXCHANGE_RATE_MICROS } from './money';
import { resolveEffectiveExpenses, type LedgerEntry } from './ledger';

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
  /** What this entry adds to "they owe you", in the target currency; negative means you owe them. */
  readonly deltaMinor: number;
}

export interface PairwiseLedger {
  readonly items: readonly PairwiseItem[];
  /** Positive: they owe you. Negative: you owe them. In the target currency. */
  readonly netMinor: number;
}

const paidBy = (e: LedgerEntry, ids: ReadonlySet<string>) =>
  e.payers.reduce((acc, p) => (ids.has(p.participantId) ? acc + p.paidMinor : acc), 0);
const shareOf = (e: LedgerEntry, ids: ReadonlySet<string>) =>
  e.splits.reduce((acc, s) => (ids.has(s.participantId) ? acc + s.shareMinor : acc), 0);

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
  const items: PairwiseItem[] = [];

  const consider = (e: LedgerEntry, rootId: string, kind: PairwiseItem['kind']) => {
    const myPaid = paidBy(e, myIds);
    const theirPaid = paidBy(e, theirIds);
    const myShare = shareOf(e, myIds);
    const theirShare = shareOf(e, theirIds);
    const iAmIn = myPaid > 0 || myShare > 0;
    const theyAreIn = theirPaid > 0 || theirShare > 0;
    if (!iAmIn || !theyAreIn) return;

    const totalPaid = e.payers.reduce((acc, p) => acc + p.paidMinor, 0);
    if (totalPaid <= 0) return;
    const raw = Math.round((theirShare * myPaid - myShare * theirPaid) / totalPaid);

    const currency = e.currency.trim().toUpperCase();
    const rate =
      currency === target
        ? DEFAULT_EXCHANGE_RATE_MICROS
        : !e.baseCurrency || e.baseCurrency.trim().toUpperCase() === target
          ? e.exchangeRateMicros
          : null;
    if (rate === null || rate <= 0) return;

    items.push({
      rootId,
      kind,
      description: e.description,
      createdAtMs: e.createdAtMs,
      groupId: e.groupId ?? null,
      amountMinor: e.amountMinor,
      currency: e.currency,
      myShareMinor: myShare,
      theirShareMinor: theirShare,
      deltaMinor: convertAmountMinor(raw, rate),
    });
  };

  for (const r of resolveEffectiveExpenses(entries)) {
    if (!r.isDeleted) consider(r.effectiveEntry, r.rootId, 'EXPENSE');
  }
  for (const e of entries) {
    if (e.kind === 'SETTLEMENT') consider(e, e.id, 'SETTLEMENT');
  }

  items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  return { items, netMinor: items.reduce((acc, i) => acc + i.deltaMinor, 0) };
}
