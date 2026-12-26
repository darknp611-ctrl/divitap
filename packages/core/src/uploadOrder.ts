import type { OutboxEntityType, OutboxMutation } from './sync';

/**
 * Parent-first upload order (docs/architecture/sync/02-parent-first-upload.md): groups, then members,
 * then friends, then updates to them, then ledger rows. Within a rank, oldest first.
 */
const RANK: Record<OutboxEntityType, number> = {
  group: 1,
  group_member: 2,
  friend: 3,
  personal_space: 3,
  import_batch: 3.5,
  group_update: 4,
  group_member_update: 4,
  friend_update: 4,
  // Before inserts: a payment that was taken back can be filed again under the same key.
  personal_entry_delete: 4.5,
  ledger_entry: 5,
  personal_entry: 5,
  personal_entry_update: 6,
  personal_space_delete: 7,
};

/** The row an update changes is identified like its insert. */
const BASE_TYPE: Partial<Record<OutboxEntityType, OutboxEntityType>> = {
  group_update: 'group',
  group_member_update: 'group_member',
  friend_update: 'friend',
  personal_entry_update: 'personal_entry',
  personal_entry_delete: 'personal_entry',
  personal_space_delete: 'personal_space',
};

/** Identifies the server row an outbox item writes, e.g. `group:<id>`. */
export function outboxEntityKey(item: Pick<OutboxMutation, 'entityType' | 'entityId'>): string {
  return `${BASE_TYPE[item.entityType] ?? item.entityType}:${item.entityId}`;
}

interface BatchIds {
  readonly groups: ReadonlyArray<{ readonly id: string }>;
  readonly members: ReadonlyArray<{ readonly id: string; readonly groupId: string }>;
  readonly friends: ReadonlyArray<{ readonly id: string }>;
  readonly entries: ReadonlyArray<{ readonly id: string; readonly groupId?: string | null; readonly friendLinkId?: string | null }>;
}

/** The server rows an import batch creates. */
export function importBatchKeys(payload: unknown): string[] {
  const p = payload as BatchIds;
  return [
    ...p.groups.map((g) => `group:${g.id}`),
    ...p.members.map((m) => `group_member:${m.id}`),
    ...p.friends.map((f) => `friend:${f.id}`),
    ...p.entries.map((e) => `ledger_entry:${e.id}`),
  ];
}

/** The rows that must exist on the server before this item can upload. */
export function outboxParentKeys(item: OutboxMutation): string[] {
  const p = (item.payload ?? {}) as {
    groupId?: string | null;
    friendLinkId?: string | null;
    targetEntryId?: string | null;
    replacedById?: string | null;
    spaceId?: string | null;
  };
  switch (item.entityType) {
    case 'group_member':
      return p.groupId ? [`group:${p.groupId}`] : [];
    case 'ledger_entry':
      return [
        p.groupId ? `group:${p.groupId}` : null,
        p.friendLinkId ? `friend:${p.friendLinkId}` : null,
        p.targetEntryId ? `ledger_entry:${p.targetEntryId}` : null,
        // The server may refuse the correction; the old payment must then still count for everyone.
        p.replacedById ? `ledger_entry:${p.replacedById}` : null,
      ].filter((k): k is string => k !== null);
    case 'personal_entry':
      return p.spaceId ? [`personal_space:${p.spaceId}`] : [];
    case 'import_batch': {
      const batch = item.payload as BatchIds;
      const own = new Set(importBatchKeys(batch));
      const needed = [...batch.members, ...batch.entries].map((r) =>
        r.groupId ? `group:${r.groupId}` : `friend:${(r as BatchIds['entries'][number]).friendLinkId}`
      );
      return [...new Set(needed)].filter((k) => !own.has(k));
    }
    case 'group_update':
    case 'group_member_update':
    case 'friend_update':
    case 'personal_entry_update':
      return [outboxEntityKey(item)];
    default:
      return [];
  }
}

export function sortForUpload<T extends OutboxMutation>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) => RANK[a.entityType] - RANK[b.entityType] || a.createdAtMs - b.createdAtMs
  );
}

export interface ParentBlock {
  readonly parentKey: string;
  /** pending: try again after the parent uploads. failed: the parent was refused and needs the user. */
  readonly reason: 'pending' | 'failed';
}

/**
 * Whether a queued parent still stands in the way. A parent that is not queued (already uploaded, or
 * pulled from the server) never blocks. `queue` is the whole outbox with current statuses.
 */
export function blockingParent(item: OutboxMutation, queue: readonly OutboxMutation[]): ParentBlock | null {
  const parentKeys = outboxParentKeys(item);
  if (parentKeys.length === 0) return null;
  const waiting = queue
    .filter((q) => q.id !== item.id && q.status !== 'SYNCED')
    .map((q) => ({ status: q.status, keys: insertKeys(q) }));
  for (const parentKey of parentKeys) {
    const parents = waiting.filter((q) => q.keys.includes(parentKey));
    if (parents.some((q) => q.status === 'FAILED')) return { parentKey, reason: 'failed' };
    if (parents.length > 0) return { parentKey, reason: 'pending' };
  }
  return null;
}

/** Only inserts create a row, so only they can be the parent of another item. */
function insertKeys(item: OutboxMutation): string[] {
  if (item.entityType === 'import_batch') return importBatchKeys(item.payload);
  return BASE_TYPE[item.entityType] ? [] : [outboxEntityKey(item)];
}
