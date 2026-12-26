import { convertAmountMinor, DEFAULT_EXCHANGE_RATE_MICROS } from './money';
import type { SplitShare, SplitType } from './splits';

export type LedgerEntryKind =
  | 'EXPENSE'
  | 'EDIT'
  | 'DELETE'
  | 'SETTLEMENT'
  | 'DISPUTE_OPEN'
  | 'DISPUTE_RESOLVE'
  | 'COMMENT';

export interface PayerContribution {
  readonly participantId: string;
  readonly paidMinor: number;
}

export interface LedgerEntry {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly kind: LedgerEntryKind;
  readonly targetEntryId?: string | null;
  /** On the DELETE of a corrected payment: the payment that takes its place, which uploads first. */
  readonly replacedById?: string | null;
  readonly groupId?: string | null;
  readonly friendLinkId?: string | null;
  readonly createdBy: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly exchangeRateMicros: number;
  readonly baseCurrency?: string | null;
  readonly recurringRuleId?: string | null;
  /** Spending category, e.g. 'Food'. Null on entries made before categories. */
  readonly category?: string | null;
  readonly splitType?: SplitType | null;
  readonly payers: readonly PayerContribution[];
  readonly splits: readonly SplitShare[];
  readonly description: string;
  readonly version: number;
  readonly createdAtMs: number;
}

export interface DebtTransfer {
  readonly from: string;
  readonly to: string;
  readonly amountMinor: number;
}

export interface ResolvedExpense {
  readonly rootId: string;
  readonly effectiveEntry: LedgerEntry;
  readonly isDeleted: boolean;
  readonly isDisputed: boolean;
}

export function resolveEffectiveExpenses(entries: readonly LedgerEntry[]): ResolvedExpense[] {
  // Expenses first: a phone whose clock is behind can stamp an edit earlier than the expense it changes.
  const ordered = [...entries].sort(
    (a, b) => Number(a.kind !== 'EXPENSE') - Number(b.kind !== 'EXPENSE') || a.createdAtMs - b.createdAtMs
  );
  const byRoot = new Map<string, ResolvedExpense>();

  for (const e of ordered) {
    if (e.kind === 'EXPENSE') {
      byRoot.set(e.id, {
        rootId: e.id,
        effectiveEntry: e,
        isDeleted: false,
        isDisputed: false,
      });
    } else if (e.kind === 'EDIT' && e.targetEntryId) {
      const existing = byRoot.get(e.targetEntryId);
      if (existing && !existing.isDeleted && e.version >= existing.effectiveEntry.version) {
        byRoot.set(e.targetEntryId, {
          ...existing,
          // An edit changes the expense, not the day it happened.
          effectiveEntry: { ...e, createdAtMs: existing.effectiveEntry.createdAtMs },
        });
      }
    } else if (e.kind === 'DELETE' && e.targetEntryId) {
      const existing = byRoot.get(e.targetEntryId);
      if (existing) {
        byRoot.set(e.targetEntryId, {
          ...existing,
          isDeleted: true,
        });
      }
    } else if (e.kind === 'DISPUTE_OPEN' && e.targetEntryId) {
      const existing = byRoot.get(e.targetEntryId);
      if (existing) {
        byRoot.set(e.targetEntryId, { ...existing, isDisputed: true });
      }
    } else if (e.kind === 'DISPUTE_RESOLVE' && e.targetEntryId) {
      const existing = byRoot.get(e.targetEntryId);
      if (existing) {
        byRoot.set(e.targetEntryId, { ...existing, isDisputed: false });
      }
    }
  }

  return Array.from(byRoot.values());
}

/** Settlements that still count: one recorded by mistake is removed by a DELETE that points at it. */
export function activeSettlements(entries: readonly LedgerEntry[]): LedgerEntry[] {
  const deleted = new Set(entries.filter((e) => e.kind === 'DELETE').map((e) => e.targetEntryId));
  return entries.filter((e) => e.kind === 'SETTLEMENT' && !deleted.has(e.id));
}

/** One expense or payment as it stands now. A payment is never edited: a correction replaces it (replaceSettlement). */
export function resolveRoot(entries: readonly LedgerEntry[], rootId: string): ResolvedExpense | undefined {
  const root = entries.find((e) => e.id === rootId);
  if (root?.kind !== 'SETTLEMENT') return resolveEffectiveExpenses(entries).find((r) => r.rootId === rootId);
  const about = entries.filter((e) => e.targetEntryId === rootId).sort((a, b) => a.createdAtMs - b.createdAtMs);
  const lastDispute = about.filter((e) => e.kind === 'DISPUTE_OPEN' || e.kind === 'DISPUTE_RESOLVE').pop();
  return { rootId, effectiveEntry: root, isDeleted: about.some((e) => e.kind === 'DELETE'), isDisputed: lastDispute?.kind === 'DISPUTE_OPEN' };
}

/**
 * Corrects a payment: the old one stops counting and the new one takes its place and its day. Save both or neither.
 * shortcut: two people correcting the same payment at once leave two; make EDIT count for payments if that happens.
 */
export function replaceSettlement(
  old: LedgerEntry,
  next: LedgerEntry,
  by: { readonly deleteId: string; readonly deleteKey: string; readonly nowMs: number }
): [LedgerEntry, LedgerEntry] {
  return [
    {
      ...old,
      id: by.deleteId,
      idempotencyKey: by.deleteKey,
      kind: 'DELETE',
      targetEntryId: old.id,
      replacedById: next.id,
      createdBy: next.createdBy,
      amountMinor: 0,
      payers: [],
      splits: [],
      description: `Corrected: ${old.description}`,
      version: old.version + 1,
      createdAtMs: by.nowMs,
    },
    { ...next, createdAtMs: old.createdAtMs },
  ];
}

/** Every person's net per currency, over all non-deleted expenses and settlements. Zero nets are left out. */
export function netByCurrency(entries: readonly LedgerEntry[]): Map<string, Map<string, number>> {
  const byCurrency = new Map<string, Map<string, number>>();
  const counted = [
    ...resolveEffectiveExpenses(entries).filter((r) => !r.isDeleted).map((r) => r.effectiveEntry),
    ...activeSettlements(entries),
  ];
  for (const e of counted) {
    const currency = e.currency.trim().toUpperCase();
    const net = byCurrency.get(currency) ?? new Map<string, number>();
    byCurrency.set(currency, net);
    for (const p of e.payers) net.set(p.participantId, (net.get(p.participantId) ?? 0) + p.paidMinor);
    for (const s of e.splits) net.set(s.participantId, (net.get(s.participantId) ?? 0) - s.shareMinor);
  }
  for (const [currency, net] of byCurrency) {
    for (const [id, minor] of net) if (minor === 0) net.delete(id);
    if (net.size === 0) byCurrency.delete(currency);
  }
  return byCurrency;
}

const sortedNonZero = (net: ReadonlyMap<string, number>): Record<string, number> =>
  Object.fromEntries([...net].filter(([, bal]) => bal !== 0).sort((a, b) => a[0].localeCompare(b[0])));

/**
 * Computes net balances (positive = owed to participant, negative = participant owes)
 * across all non-deleted expenses and settlements in a given currency.
 */
export function computeNetBalances(
  entries: readonly LedgerEntry[],
  currency: string
): Record<string, number> {
  return sortedNonZero(netByCurrency(entries).get(currency.trim().toUpperCase()) ?? new Map());
}

/**
 * Simplifies debts while strictly preserving every participant's net balance.
 */
export function simplifyDebts(balances: Readonly<Record<string, number>>): DebtTransfer[] {
  const creditors: Array<{ id: string; amount: number }> = [];
  const debtors: Array<{ id: string; amount: number }> = [];

  let netSum = 0;
  for (const [id, bal] of Object.entries(balances)) {
    netSum += bal;
    if (bal > 0) creditors.push({ id, amount: bal });
    else if (bal < 0) debtors.push({ id, amount: -bal });
  }
  if (netSum !== 0) {
    throw new Error(`Balances must sum to 0, got ${netSum}`);
  }

  const sortDescThenId = (a: { id: string; amount: number }, b: { id: string; amount: number }) =>
    b.amount !== a.amount ? b.amount - a.amount : a.id.localeCompare(b.id);

  creditors.sort(sortDescThenId);
  debtors.sort(sortDescThenId);

  const transfers: DebtTransfer[] = [];
  let ci = 0;
  let di = 0;

  while (ci < creditors.length && di < debtors.length) {
    const c = creditors[ci];
    const d = debtors[di];
    const pay = Math.min(c.amount, d.amount);
    if (pay > 0) {
      transfers.push({ from: d.id, to: c.id, amountMinor: pay });
    }
    c.amount -= pay;
    d.amount -= pay;
    if (c.amount === 0) ci += 1;
    if (d.amount === 0) di += 1;
  }

  return transfers;
}

export function createRefundReversalEntry(
  original: LedgerEntry,
  refundId: string,
  idempotencyKey: string,
  createdAtMs: number
): LedgerEntry {
  return {
    id: refundId,
    idempotencyKey,
    kind: 'EXPENSE',
    targetEntryId: original.id,
    groupId: original.groupId ?? null,
    friendLinkId: original.friendLinkId ?? null,
    createdBy: original.createdBy,
    amountMinor: original.amountMinor,
    currency: original.currency,
    exchangeRateMicros: original.exchangeRateMicros,
    splitType: original.splitType ?? 'exact',
    // Swap payer/participant roles to reverse the original expense cleanly without negative minor units
    payers: original.splits.map((s) => ({ participantId: s.participantId, paidMinor: s.shareMinor })),
    splits: original.payers.map((p) => ({ participantId: p.participantId, shareMinor: p.paidMinor })),
    description: `Refund: ${original.description}`,
    version: 1,
    createdAtMs,
  };
}

/**
 * The newest known rate into `targetCurrency` for each currency, taken from expenses that recorded one.
 * Settlements carry no rate of their own.
 */
export function latestRates(entries: readonly LedgerEntry[], targetCurrency: string): Map<string, number> {
  const target = targetCurrency.trim().toUpperCase();
  const rates = new Map<string, number>();
  const expenses = resolveEffectiveExpenses(entries)
    .filter((r) => !r.isDeleted)
    .map((r) => r.effectiveEntry)
    .sort((a, b) => a.createdAtMs - b.createdAtMs);
  for (const e of expenses) {
    const base = e.baseCurrency?.trim().toUpperCase();
    // Old entries have no base: a typed rate was for the target, the untouched 1:1 default means "no rate".
    const usable = base ? base === target : e.exchangeRateMicros !== DEFAULT_EXCHANGE_RATE_MICROS;
    if (usable && e.exchangeRateMicros > 0) rates.set(e.currency.trim().toUpperCase(), e.exchangeRateMicros);
  }
  rates.set(target, DEFAULT_EXCHANGE_RATE_MICROS);
  return rates;
}

/**
 * Net balances converted into `targetCurrency`. Each currency is netted first and only what is still owed
 * is converted, at the newest rate, so a debt settled in its own currency is exactly zero in every other.
 * Zero-sum is preserved. Currencies without a rate are left out: show `listUnconvertedCurrencies` beside it.
 * `rateSource` lets a part of the ledger use rates known from the whole ledger.
 */
export function computeConvertedNetBalances(
  entries: readonly LedgerEntry[],
  targetCurrency: string,
  rateSource: readonly LedgerEntry[] = entries
): Record<string, number> {
  const rates = latestRates(rateSource, targetCurrency);
  const total = new Map<string, number>();
  for (const [currency, net] of netByCurrency(entries)) {
    const rate = rates.get(currency);
    if (rate === undefined) continue;
    const ids = [...net.keys()].sort((a, b) => a.localeCompare(b));
    const converted = new Map(ids.map((id) => [id, convertAmountMinor(net.get(id) ?? 0, rate, currency, targetCurrency)]));
    // Rounding drift goes to the first creditor (or first id) so balances stay exactly zero-sum.
    const drift = [...converted.values()].reduce((acc, v) => acc + v, 0);
    if (drift !== 0) {
      const anchor = ids.find((id) => (converted.get(id) ?? 0) > 0) ?? ids[0];
      converted.set(anchor, (converted.get(anchor) ?? 0) - drift);
    }
    for (const [id, minor] of converted) total.set(id, (total.get(id) ?? 0) + minor);
  }
  return sortedNonZero(total);
}

/** Currencies with money still owed that a converted balance has to leave out, because no rate is known. */
export function listUnconvertedCurrencies(
  entries: readonly LedgerEntry[],
  targetCurrency: string,
  rateSource: readonly LedgerEntry[] = entries
): string[] {
  const rates = latestRates(rateSource, targetCurrency);
  return [...netByCurrency(entries).keys()].filter((c) => !rates.has(c)).sort();
}

export function listCurrenciesInEntries(entries: readonly LedgerEntry[]): string[] {
  const set = new Set<string>();
  for (const resolved of resolveEffectiveExpenses(entries)) {
    if (!resolved.isDeleted) {
      set.add(resolved.effectiveEntry.currency.toUpperCase());
    }
  }
  for (const e of activeSettlements(entries)) set.add(e.currency.toUpperCase());
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}
