import type { LedgerEntry } from '@juvaru/core';

interface GroupLike {
  readonly id: string;
  readonly archivedAt?: number | null;
}

/** The active groups this user adds expenses to most, most-used first; ties keep the given order. */
export function topGroupsByUsage<G extends GroupLike>(
  groups: readonly G[],
  entries: readonly LedgerEntry[],
  limit = 3
): G[] {
  const usage = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind === 'DELETE' || !entry.groupId) continue;
    usage.set(entry.groupId, (usage.get(entry.groupId) ?? 0) + 1);
  }
  return groups
    .filter((g) => !g.archivedAt)
    .map((g, index) => ({ g, index, count: usage.get(g.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .slice(0, limit)
    .map((x) => x.g);
}
