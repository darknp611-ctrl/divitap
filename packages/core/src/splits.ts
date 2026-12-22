export type SplitType =
  | 'equal'
  | 'exact'
  | 'percent'
  | 'shares'
  | 'adjustment'
  | 'manual_itemized';

export interface SplitShare {
  readonly participantId: string;
  readonly shareMinor: number;
}

export interface ExactAllocation {
  readonly participantId: string;
  readonly amountMinor: number;
}

export interface PercentAllocation {
  readonly participantId: string;
  /** Basis points (100 bps = 1%, 10_000 bps = 100%) */
  readonly basisPoints: number;
}

export interface WeightAllocation {
  readonly participantId: string;
  readonly weight: number;
}

export interface AdjustmentAllocation {
  readonly participantId: string;
  readonly adjustmentMinor: number;
}

export interface ItemizedLine {
  readonly amountMinor: number;
  readonly participantIds: readonly string[];
}

function assertNonNegativeSafeInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer, received ${value}`);
  }
}

function uniqueSortedIds(ids: readonly string[]): string[] {
  const unique = Array.from(new Set(ids));
  if (unique.length !== ids.length) {
    throw new Error('Duplicate participantId in split input');
  }
  if (unique.length === 0) {
    throw new Error('At least one participant is required');
  }
  return unique.sort((a, b) => a.localeCompare(b));
}

/**
 * Allocates `totalMinor` proportionally across integer weights using largest-remainder
 * with deterministic lexicographical tie-breaking by participantId.
 */
export function allocateByWeights(
  totalMinor: number,
  allocations: readonly WeightAllocation[]
): SplitShare[] {
  assertNonNegativeSafeInt(totalMinor, 'totalMinor');
  if (allocations.length === 0) {
    throw new Error('At least one participant is required');
  }

  const seen = new Set<string>();
  let totalWeight = 0;
  for (const a of allocations) {
    if (seen.has(a.participantId)) {
      throw new Error(`Duplicate participantId: ${a.participantId}`);
    }
    seen.add(a.participantId);
    if (!Number.isSafeInteger(a.weight) || a.weight <= 0) {
      throw new RangeError(`weight must be a positive safe integer, received ${a.weight}`);
    }
    totalWeight += a.weight;
  }

  const sorted = [...allocations].sort((a, b) => a.participantId.localeCompare(b.participantId));
  const preliminary = sorted.map((a) => {
    const numerator = BigInt(totalMinor) * BigInt(a.weight);
    const denom = BigInt(totalWeight);
    const floorVal = Number(numerator / denom);
    const remainder = Number(numerator % denom);
    return {
      participantId: a.participantId,
      floorVal,
      remainder,
    };
  });

  const allocatedSum = preliminary.reduce((acc, p) => acc + p.floorVal, 0);
  let leftover = totalMinor - allocatedSum;

  const byRemainder = [...preliminary].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.participantId.localeCompare(b.participantId);
  });

  const extraMap = new Map<string, number>();
  for (const item of byRemainder) {
    if (leftover <= 0) break;
    extraMap.set(item.participantId, (extraMap.get(item.participantId) ?? 0) + 1);
    leftover -= 1;
  }

  return preliminary.map((p) => ({
    participantId: p.participantId,
    shareMinor: p.floorVal + (extraMap.get(p.participantId) ?? 0),
  }));
}

export function splitEqual(totalMinor: number, participantIds: readonly string[]): SplitShare[] {
  const sorted = uniqueSortedIds(participantIds);
  return allocateByWeights(
    totalMinor,
    sorted.map((participantId) => ({ participantId, weight: 1 }))
  );
}

export function splitExact(
  totalMinor: number,
  allocations: readonly ExactAllocation[]
): SplitShare[] {
  assertNonNegativeSafeInt(totalMinor, 'totalMinor');
  const seen = new Set<string>();
  let sum = 0;
  for (const a of allocations) {
    if (seen.has(a.participantId)) {
      throw new Error(`Duplicate participantId: ${a.participantId}`);
    }
    seen.add(a.participantId);
    assertNonNegativeSafeInt(a.amountMinor, `amountMinor(${a.participantId})`);
    sum += a.amountMinor;
  }
  if (sum !== totalMinor) {
    throw new Error(`Exact split sum ${sum} does not equal totalMinor ${totalMinor}`);
  }
  return [...allocations]
    .sort((a, b) => a.participantId.localeCompare(b.participantId))
    .map((a) => ({ participantId: a.participantId, shareMinor: a.amountMinor }));
}

export function splitPercent(
  totalMinor: number,
  allocations: readonly PercentAllocation[]
): SplitShare[] {
  assertNonNegativeSafeInt(totalMinor, 'totalMinor');
  if (new Set(allocations.map((a) => a.participantId)).size !== allocations.length) {
    throw new Error('Each participant can appear only once');
  }
  let bpsSum = 0;
  const weights: WeightAllocation[] = [];
  for (const a of allocations) {
    assertNonNegativeSafeInt(a.basisPoints, `basisPoints(${a.participantId})`);
    bpsSum += a.basisPoints;
    if (a.basisPoints > 0) {
      weights.push({ participantId: a.participantId, weight: a.basisPoints });
    }
  }
  if (bpsSum !== 10_000) {
    throw new Error(`Percent basisPoints must sum to 10000, got ${bpsSum}`);
  }

  const positiveShares = new Map(
    allocateByWeights(totalMinor, weights).map((s) => [s.participantId, s.shareMinor])
  );

  return [...allocations]
    .sort((a, b) => a.participantId.localeCompare(b.participantId))
    .map((a) => ({
      participantId: a.participantId,
      shareMinor: positiveShares.get(a.participantId) ?? 0,
    }));
}

export function splitShares(
  totalMinor: number,
  allocations: readonly WeightAllocation[]
): SplitShare[] {
  return allocateByWeights(totalMinor, allocations);
}

export function splitAdjustment(
  totalMinor: number,
  allocations: readonly AdjustmentAllocation[]
): SplitShare[] {
  assertNonNegativeSafeInt(totalMinor, 'totalMinor');
  const sorted = [...allocations].sort((a, b) => a.participantId.localeCompare(b.participantId));
  uniqueSortedIds(sorted.map((a) => a.participantId));

  let adjSum = 0;
  for (const a of sorted) {
    if (!Number.isSafeInteger(a.adjustmentMinor)) {
      throw new RangeError(`adjustmentMinor must be a safe integer`);
    }
    adjSum += a.adjustmentMinor;
  }

  const baseRemaining = totalMinor - adjSum;
  if (baseRemaining < 0) {
    throw new Error(`Adjustments (${adjSum}) exceed totalMinor (${totalMinor})`);
  }

  const baseShares = splitEqual(
    baseRemaining,
    sorted.map((a) => a.participantId)
  );
  const baseMap = new Map(baseShares.map((s) => [s.participantId, s.shareMinor]));

  return sorted.map((a) => {
    const shareMinor = (baseMap.get(a.participantId) ?? 0) + a.adjustmentMinor;
    if (shareMinor < 0) {
      throw new Error(`Adjustment produces negative share for ${a.participantId}`);
    }
    return { participantId: a.participantId, shareMinor };
  });
}

export function splitManualItemized(
  items: readonly ItemizedLine[],
  extraMinor: number,
  allParticipantIds: readonly string[]
): SplitShare[] {
  assertNonNegativeSafeInt(extraMinor, 'extraMinor');
  const sortedParticipants = uniqueSortedIds(allParticipantIds);
  const subtotals = new Map<string, number>(sortedParticipants.map((id) => [id, 0]));

  let itemsTotal = 0;
  for (const item of items) {
    assertNonNegativeSafeInt(item.amountMinor, 'item.amountMinor');
    itemsTotal += item.amountMinor;
    const itemShares = splitEqual(item.amountMinor, item.participantIds);
    for (const s of itemShares) {
      if (!subtotals.has(s.participantId)) {
        throw new Error(`Item participant ${s.participantId} missing from allParticipantIds`);
      }
      subtotals.set(s.participantId, (subtotals.get(s.participantId) ?? 0) + s.shareMinor);
    }
  }

  if (extraMinor === 0) {
    return sortedParticipants.map((participantId) => ({
      participantId,
      shareMinor: subtotals.get(participantId) ?? 0,
    }));
  }

  const weights: WeightAllocation[] =
    itemsTotal > 0
      ? sortedParticipants
          .filter((id) => (subtotals.get(id) ?? 0) > 0)
          .map((id) => ({ participantId: id, weight: subtotals.get(id) ?? 0 }))
      : sortedParticipants.map((id) => ({ participantId: id, weight: 1 }));

  const extraAlloc = new Map(
    allocateByWeights(extraMinor, weights).map((s) => [s.participantId, s.shareMinor])
  );

  return sortedParticipants.map((participantId) => ({
    participantId,
    shareMinor: (subtotals.get(participantId) ?? 0) + (extraAlloc.get(participantId) ?? 0),
  }));
}
