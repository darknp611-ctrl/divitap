import { convertAmountMinor } from './money';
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
  const ordered = [...entries].sort((a, b) => a.createdAtMs - b.createdAtMs);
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
          effectiveEntry: e,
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

/**
 * Computes net balances (positive = owed to participant, negative = participant owes)
 * across all non-deleted expenses and settlements in a given currency.
 */
export function computeNetBalances(
  entries: readonly LedgerEntry[],
  currency: string
): Record<string, number> {
  const targetCurrency = currency.toUpperCase();
  const net = new Map<string, number>();

  const add = (id: string, delta: number) => {
    net.set(id, (net.get(id) ?? 0) + delta);
  };

  for (const resolved of resolveEffectiveExpenses(entries)) {
    if (resolved.isDeleted) continue;
    const e = resolved.effectiveEntry;
    if (e.currency.toUpperCase() !== targetCurrency) continue;

    for (const payer of e.payers) {
      add(payer.participantId, payer.paidMinor);
    }
    for (const share of e.splits) {
      add(share.participantId, -share.shareMinor);
    }
  }

  for (const e of entries) {
    if (e.kind !== 'SETTLEMENT') continue;
    if (e.currency.toUpperCase() !== targetCurrency) continue;
    for (const payer of e.payers) {
      add(payer.participantId, payer.paidMinor);
    }
    for (const share of e.splits) {
      add(share.participantId, -share.shareMinor);
    }
  }

  const result: Record<string, number> = {};
  for (const [id, bal] of Array.from(net.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (bal !== 0) {
      result[id] = bal;
    }
  }
  return result;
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
 * Computes net balances converted into `targetCurrency` using each entry's
 * locked `exchangeRateMicros` when `entry.baseCurrency === targetCurrency` (or
 * directly if `entry.currency === targetCurrency`). Preserves zero-sum balance
 * across participants per converted entry.
 */
export function computeConvertedNetBalances(
  entries: readonly LedgerEntry[],
  targetCurrency: string
): Record<string, number> {
  const normalizedTarget = targetCurrency.trim().toUpperCase();
  const net = new Map<string, number>();

  const applyConvertedEntry = (e: LedgerEntry) => {
    const entryCurrency = e.currency.trim().toUpperCase();
    const rate =
      entryCurrency === normalizedTarget
        ? 1_000_000
        : (e.baseCurrency?.trim().toUpperCase() === normalizedTarget || !e.baseCurrency)
          ? e.exchangeRateMicros
          : null;
    if (rate === null || rate <= 0) return;

    const rawDelta = new Map<string, number>();
    for (const payer of e.payers) {
      rawDelta.set(payer.participantId, (rawDelta.get(payer.participantId) ?? 0) + payer.paidMinor);
    }
    for (const share of e.splits) {
      rawDelta.set(
        share.participantId,
        (rawDelta.get(share.participantId) ?? 0) - share.shareMinor
      );
    }

    const participantIds = Array.from(rawDelta.keys()).sort((a, b) => a.localeCompare(b));
    if (participantIds.length === 0) return;

    let convertedSum = 0;
    const convertedById = new Map<string, number>();
    for (const pid of participantIds) {
      const converted = convertAmountMinor(rawDelta.get(pid) ?? 0, rate);
      convertedById.set(pid, converted);
      convertedSum += converted;
    }

    // Absorb +/-1 minor rounding drift on the first positive creditor (or first id) so balances stay exact zero-sum.
    if (convertedSum !== 0) {
      const anchorId =
        participantIds.find((pid) => (convertedById.get(pid) ?? 0) > 0) ?? participantIds[0];
      convertedById.set(anchorId, (convertedById.get(anchorId) ?? 0) - convertedSum);
    }

    for (const [pid, delta] of convertedById.entries()) {
      net.set(pid, (net.get(pid) ?? 0) + delta);
    }
  };

  for (const resolved of resolveEffectiveExpenses(entries)) {
    if (resolved.isDeleted) continue;
    applyConvertedEntry(resolved.effectiveEntry);
  }
  for (const e of entries) {
    if (e.kind !== 'SETTLEMENT') continue;
    applyConvertedEntry(e);
  }

  const result: Record<string, number> = {};
  for (const [id, bal] of Array.from(net.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (bal !== 0) {
      result[id] = bal;
    }
  }
  return result;
}

export function listCurrenciesInEntries(entries: readonly LedgerEntry[]): string[] {
  const set = new Set<string>();
  for (const resolved of resolveEffectiveExpenses(entries)) {
    if (!resolved.isDeleted) {
      set.add(resolved.effectiveEntry.currency.toUpperCase());
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}
