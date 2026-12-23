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
  group_update: 4,
  group_member_update: 4,
  friend_update: 4,
  ledger_entry: 5,
  personal_entry: 5,
};

/** The row an update changes is identified like its insert. */
const BASE_TYPE: Partial<Record<OutboxEntityType, OutboxEntityType>> = {
  group_update: 'group',
  group_member_update: 'group_member',
  friend_update: 'friend',
};

/** Identifies the server row an outbox item writes, e.g. `group:<id>`. */
export function outboxEntityKey(item: Pick<OutboxMutation, 'entityType' | 'entityId'>): string {
  return `${BASE_TYPE[item.entityType] ?? item.entityType}:${item.entityId}`;
}

/** The rows that must exist on the server before this item can upload. */
export function outboxParentKeys(item: OutboxMutation): string[] {
  const p = (item.payload ?? {}) as {
    groupId?: string | null;
    friendLinkId?: string | null;
    targetEntryId?: string | null;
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
      ].filter((k): k is string => k !== null);
    case 'personal_entry':
      return p.spaceId ? [`personal_space:${p.spaceId}`] : [];
    case 'group_update':
    case 'group_member_update':
    case 'friend_update':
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
  for (const parentKey of outboxParentKeys(item)) {
    const parents = queue.filter(
      (q) => q.id !== item.id && q.status !== 'SYNCED' && insertKey(q) === parentKey
    );
    if (parents.some((q) => q.status === 'FAILED')) return { parentKey, reason: 'failed' };
    if (parents.length > 0) return { parentKey, reason: 'pending' };
  }
  return null;
}

/** Only inserts create a row, so only they can be the parent of another item. */
function insertKey(item: OutboxMutation): string | null {
  return BASE_TYPE[item.entityType] ? null : outboxEntityKey(item);
}
