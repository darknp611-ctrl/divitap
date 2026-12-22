import { convertAmountMinor } from './money';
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
      myShareMinor: myShare,
      theirShareMinor: theirShare,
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
