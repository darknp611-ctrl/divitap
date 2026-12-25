import type { FriendLink } from '@divitap/core';
import { createUuidV4 } from '../../utils/formatting';
import { queueOutbox, updateWithOutbox } from './outbox';
import { getLocalDb, inTransaction } from './schema';
import { type GroupMode, type LocalFriend, type LocalGroup, type LocalGroupMember } from './types';

export async function createLocalGroup(params: {
  name: string;
  createdBy: string;
  ownerDisplayName: string;
  extraMemberNames?: readonly string[];
  groupMode?: GroupMode;
  tripCurrency?: string | null;
}): Promise<LocalGroup> {
  const db = await getLocalDb();
  const now = Date.now();
  const group: LocalGroup = {
    id: createUuidV4(),
    name: params.name.trim(),
    createdBy: params.createdBy,
    groupMode: params.groupMode ?? 'standard',
    tripCurrency: params.tripCurrency ? params.tripCurrency.trim().toUpperCase() : null,
    logo: null,
    archivedAt: null,
    createdAtMs: now,
  };

  await inTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO local_groups (id, name, created_by, group_mode, trip_currency, archived_at, created_at_ms)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
      [group.id, group.name, group.createdBy, group.groupMode, group.tripCurrency, group.createdAtMs]
    );
    await queueOutbox(db, 'group', group.id, group);
    const members: LocalGroupMember[] = [
      {
        id: createUuidV4(),
        groupId: group.id,
        userId: params.createdBy,
        displayName: params.ownerDisplayName,
        role: 'owner',
        leftAtMs: null,
        joinedAtMs: now,
      },
      ...(params.extraMemberNames ?? [])
        .map((n) => n.trim())
        .filter((n) => n.length > 0)
        .map((displayName) => ({
          id: createUuidV4(),
          groupId: group.id,
          userId: null,
          displayName,
          role: 'member' as const,
          leftAtMs: null,
          joinedAtMs: now,
        })),
    ];
    for (const m of members) {
      await db.runAsync(
        `INSERT INTO local_group_members (id, group_id, user_id, display_name, role, left_at_ms, joined_at_ms)
         VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        [m.id, m.groupId, m.userId, m.displayName, m.role, m.joinedAtMs]
      );
      await queueOutbox(db, 'group_member', m.id, m);
    }
  });

  return group;
}

export async function listLocalGroups(): Promise<LocalGroup[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    created_by: string;
    group_mode: GroupMode | null;
    trip_currency: string | null;
    logo: string | null;
    archived_at: number | null;
    created_at_ms: number;
    version: number;
  }>(`SELECT * FROM local_groups ORDER BY created_at_ms DESC`);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    createdBy: r.created_by,
    groupMode: r.group_mode ?? 'standard',
    tripCurrency: r.trip_currency ?? null,
    logo: r.logo ?? null,
    archivedAt: r.archived_at,
    gone: r.archived_at !== null && r.version === 0,
    createdAtMs: r.created_at_ms,
  }));
}

export async function updateLocalGroupMode(
  groupId: string,
  groupMode: GroupMode,
  tripCurrency: string | null = null
): Promise<void> {
  const trip = tripCurrency ? tripCurrency.trim().toUpperCase() : null;
  await updateWithOutbox('local_groups', 'group_update', groupId, 'group_mode = ?, trip_currency = ?', [groupMode, trip], {
    groupMode,
    tripCurrency: trip,
  });
}

export async function updateLocalGroupDetails(groupId: string, details: { readonly name: string; readonly logo: string | null }): Promise<void> {
  await updateWithOutbox('local_groups', 'group_update', groupId, 'name = ?, logo = ?', [details.name, details.logo], { ...details });
}

export async function archiveLocalGroup(groupId: string): Promise<void> {
  const archivedAt = Date.now();
  await updateWithOutbox('local_groups', 'group_update', groupId, 'archived_at = ?', [archivedAt], { archivedAt });
}

export async function unarchiveLocalGroup(groupId: string): Promise<void> {
  await updateWithOutbox('local_groups', 'group_update', groupId, 'archived_at = NULL', [], { archivedAt: null });
}

export async function listLocalGroupMembers(groupId?: string): Promise<LocalGroupMember[]> {
  const db = await getLocalDb();
  const rows = groupId
    ? await db.getAllAsync<{
        id: string;
        group_id: string;
        user_id: string | null;
        display_name: string;
        role: 'owner' | 'member';
        left_at_ms: number | null;
        joined_at_ms: number;
      }>(
        `SELECT * FROM local_group_members WHERE group_id = ? AND left_at_ms IS NULL ORDER BY joined_at_ms ASC`,
        [groupId]
      )
    : await db.getAllAsync<{
        id: string;
        group_id: string;
        user_id: string | null;
        display_name: string;
        role: 'owner' | 'member';
        left_at_ms: number | null;
        joined_at_ms: number;
      }>(`SELECT * FROM local_group_members WHERE left_at_ms IS NULL ORDER BY joined_at_ms ASC`);

  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    userId: r.user_id,
    displayName: r.display_name,
    role: r.role,
    leftAtMs: r.left_at_ms,
    joinedAtMs: r.joined_at_ms,
  }));
}

/** People who left or were removed. Past expenses still name them and still count for their account. */
export async function listFormerLocalGroupMembers(): Promise<LocalGroupMember[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    group_id: string;
    user_id: string | null;
    display_name: string;
    role: 'owner' | 'member';
    left_at_ms: number | null;
    joined_at_ms: number;
  }>(`SELECT * FROM local_group_members WHERE left_at_ms IS NOT NULL ORDER BY joined_at_ms ASC`);
  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    userId: r.user_id,
    displayName: r.display_name,
    role: r.role,
    leftAtMs: r.left_at_ms,
    joinedAtMs: r.joined_at_ms,
  }));
}

export async function addLocalGroupMember(
  groupId: string,
  displayName: string,
  userId: string | null = null
): Promise<LocalGroupMember> {
  const db = await getLocalDb();
  const member: LocalGroupMember = {
    id: createUuidV4(),
    groupId,
    userId,
    displayName: displayName.trim(),
    role: 'member',
    leftAtMs: null,
    joinedAtMs: Date.now(),
  };
  await inTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO local_group_members (id, group_id, user_id, display_name, role, left_at_ms, joined_at_ms)
       VALUES (?, ?, ?, ?, 'member', NULL, ?)`,
      [member.id, member.groupId, member.userId, member.displayName, member.joinedAtMs]
    );
    await queueOutbox(db, 'group_member', member.id, member);
  });
  return member;
}

export async function removeLocalGroupMember(memberId: string): Promise<void> {
  const leftAtMs = Date.now();
  await updateWithOutbox('local_group_members', 'group_member_update', memberId, 'left_at_ms = ?', [leftAtMs], {
    leftAtMs,
  });
}

export async function createLocalFriend(params: {
  ownerUserId: string;
  displayName: string;
  placeholderEmail?: string | null;
}): Promise<LocalFriend> {
  const db = await getLocalDb();
  const friend: LocalFriend = {
    id: createUuidV4(),
    ownerUserId: params.ownerUserId,
    friendUserId: null,
    displayName: params.displayName.trim(),
    placeholderEmail: params.placeholderEmail?.trim() || null,
    claimedAtMs: null,
    createdAtMs: Date.now(),
  };
  await inTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO local_friends (id, owner_user_id, friend_user_id, display_name, placeholder_email, claimed_at_ms, created_at_ms)
       VALUES (?, ?, NULL, ?, ?, NULL, ?)`,
      [friend.id, friend.ownerUserId, friend.displayName, friend.placeholderEmail, friend.createdAtMs]
    );
    await queueOutbox(db, 'friend', friend.id, friend);
  });
  return friend;
}

export async function listLocalFriends(): Promise<LocalFriend[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    owner_user_id: string;
    friend_user_id: string | null;
    display_name: string;
    placeholder_email: string | null;
    claimed_at_ms: number | null;
    owner_name: string | null;
    friend_removed_at_ms: number | null;
    created_at_ms: number;
  }>(`SELECT * FROM local_friends WHERE removed_at_ms IS NULL ORDER BY created_at_ms DESC`);

  return rows.map((r) => ({
    id: r.id,
    ownerUserId: r.owner_user_id,
    friendUserId: r.friend_user_id,
    displayName: r.display_name,
    placeholderEmail: r.placeholder_email,
    claimedAtMs: r.claimed_at_ms,
    ownerName: r.owner_name,
    friendRemovedAtMs: r.friend_removed_at_ms,
    createdAtMs: r.created_at_ms,
  }));
}

/** Every 1:1 row that has two accounts, removed ones too: their old entries still name both people. */
export async function listFriendLinks(): Promise<FriendLink[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{ id: string; owner_user_id: string; friend_user_id: string }>(
    `SELECT id, owner_user_id, friend_user_id FROM local_friends WHERE friend_user_id IS NOT NULL`
  );
  return rows.map((r) => ({ id: r.id, ownerUserId: r.owner_user_id, friendUserId: r.friend_user_id }));
}

/** Removes a friend from your lists (kept on record so past expenses stay intact). Settle the balance first. */
export async function removeLocalFriend(friendId: string, side: 'owner' | 'friend' = 'owner'): Promise<void> {
  const removedAtMs = Date.now();
  if (side === 'friend') {
    await updateWithOutbox('local_friends', 'friend_update', friendId, 'friend_removed_at_ms = ?', [removedAtMs], { friendRemovedAtMs: removedAtMs });
    return;
  }
  await updateWithOutbox('local_friends', 'friend_update', friendId, 'removed_at_ms = ?', [removedAtMs], { removedAtMs });
}

/**
 * Records that a placeholder friend was matched to an email. friend_user_id stays null until a real
 * account claims it (it used to hold 'claimed-<id>', which is not a user id and the server refuses).
 */
export async function claimLocalFriend(friendId: string, claimedEmail: string): Promise<void> {
  const placeholderEmail = claimedEmail.trim() || null;
  const claimedAtMs = Date.now();
  await updateWithOutbox(
    'local_friends',
    'friend_update',
    friendId,
    'friend_user_id = NULL, placeholder_email = ?, claimed_at_ms = ?',
    [placeholderEmail, claimedAtMs],
    { placeholderEmail, claimedAtMs }
  );
}
