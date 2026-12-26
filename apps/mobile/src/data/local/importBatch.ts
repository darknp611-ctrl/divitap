import { DEFAULT_EXCHANGE_RATE_MICROS, importKey, type ImportPlan, type LedgerEntry } from '@divitap/core';
import { createUuidV4 } from '../../utils/formatting';
import { assertAddsUp, insertLedgerRow } from './ledger';
import { queueOutbox } from './outbox';
import { getLocalDb, inTransaction } from './schema';
import type { ImportBatchPayload, LocalFriend, LocalGroup, LocalGroupMember } from './types';

export interface ImportTarget {
  readonly selfId: string;
  readonly selfColumn: string | null;
  readonly selfName: string;
  /** The group chosen for the file, or null for a new one or for friend balances. */
  readonly groupId: string | null;
  readonly groupName: string;
  readonly emails: Readonly<Record<string, string | null>>;
}

/** Writes a finished plan: everything in one transaction, and one upload for all of it. */
export async function importLocally(plan: ImportPlan, target: ImportTarget): Promise<void> {
  if (plan.blockers.length > 0) throw new Error('This import still has something to settle');
  const now = Date.now();
  const inGroup = plan.entries[0].scope === 'group';
  const group: LocalGroup | null = plan.newGroup
    ? { id: createUuidV4(), name: target.groupName, createdBy: target.selfId, groupMode: 'standard', tripCurrency: null, logo: null, archivedAt: null, createdAtMs: now }
    : null;
  const groupId = inGroup ? group?.id ?? target.groupId : null;
  const ids = new Map<string, string>(Object.entries(plan.matched));
  const members: LocalGroupMember[] = [];
  const friends: LocalFriend[] = [];
  if (group) {
    members.push({ id: createUuidV4(), groupId: group.id, userId: target.selfId, displayName: target.selfName, role: 'owner', leftAtMs: null, joinedAtMs: now });
  }
  for (const name of plan.newPeople) {
    const id = createUuidV4();
    ids.set(name, id);
    if (groupId) members.push({ id, groupId, userId: null, displayName: name, role: 'member', leftAtMs: null, joinedAtMs: now });
    else friends.push({ id, ownerUserId: target.selfId, friendUserId: null, displayName: name, placeholderEmail: target.emails[name] ?? null, claimedAtMs: null, createdAtMs: now });
  }
  const idOf = (person: string | null): string => {
    const id = person === null || person === target.selfColumn ? target.selfId : ids.get(person);
    if (!id) throw new Error('Import names someone who was not matched');
    return id;
  };

  const entries = plan.entries.map((e): LedgerEntry => {
    const friendLinkId = groupId ? null : idOf(e.friend);
    const entry: LedgerEntry = {
      id: createUuidV4(),
      idempotencyKey: importKey(groupId ?? (friendLinkId as string), e.content),
      kind: e.kind,
      groupId,
      friendLinkId,
      createdBy: target.selfId,
      amountMinor: e.amountMinor,
      currency: e.currency,
      exchangeRateMicros: DEFAULT_EXCHANGE_RATE_MICROS,
      baseCurrency: e.baseCurrency,
      category: e.category,
      splitType: 'exact',
      payers: e.payers.map((p) => ({ participantId: idOf(p.person), paidMinor: p.paidMinor })),
      splits: e.splits.map((x) => ({ participantId: idOf(x.person), shareMinor: x.shareMinor })),
      description: e.description,
      version: 1,
      // Noon UTC is the same calendar day nearly everywhere; midnight would show as the day before in the Americas.
      createdAtMs: e.dateIso ? Date.parse(`${e.dateIso}T12:00:00Z`) : now,
    };
    assertAddsUp(entry);
    return entry;
  });

  const payload: ImportBatchPayload = { groups: group ? [group] : [], members, friends, entries };
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    if (group) {
      await db.runAsync(
        `INSERT INTO local_groups (id, name, created_by, group_mode, trip_currency, archived_at, created_at_ms) VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        [group.id, group.name, group.createdBy, group.groupMode, group.tripCurrency, group.createdAtMs]
      );
    }
    for (const m of members) {
      await db.runAsync(
        `INSERT INTO local_group_members (id, group_id, user_id, display_name, role, left_at_ms, joined_at_ms) VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        [m.id, m.groupId, m.userId, m.displayName, m.role, m.joinedAtMs]
      );
    }
    for (const f of friends) {
      await db.runAsync(
        `INSERT INTO local_friends (id, owner_user_id, friend_user_id, display_name, placeholder_email, claimed_at_ms, created_at_ms) VALUES (?, ?, NULL, ?, ?, NULL, ?)`,
        [f.id, f.ownerUserId, f.displayName, f.placeholderEmail, f.createdAtMs]
      );
    }
    for (const e of entries) await insertLedgerRow(db, e);
    // Named after its new group, so the download does not archive a group the server has not seen yet.
    await queueOutbox(db, 'import_batch', group?.id ?? createUuidV4(), payload);
  });
}
