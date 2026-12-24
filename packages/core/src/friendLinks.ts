import type { LedgerEntry } from './ledger';

/** A 1:1 friend row. Its owner made it; `friendUserId` is set once the other person accepted the friend code. */
export interface FriendLink {
  readonly id: string;
  readonly ownerUserId: string;
  readonly friendUserId: string | null;
}

/** The other person's account, seen by `me`. Null while the friend has not linked an account. */
export function otherAccount(link: FriendLink, me: string): string | null {
  return link.friendUserId === me ? link.ownerUserId : link.friendUserId;
}

function mapPeople(entry: LedgerEntry, map: (id: string) => string): LedgerEntry {
  return {
    ...entry,
    payers: entry.payers.map((p) => ({ ...p, participantId: map(p.participantId) })),
    splits: entry.splits.map((s) => ({ ...s, participantId: map(s.participantId) })),
  };
}

/**
 * Screens call the other person by the friend row's id. In a stored entry that id always means the friend,
 * never the owner, so on the friend's own phone it is them.
 */
export function entryForView(entry: LedgerEntry, link: FriendLink, me: string): LedgerEntry {
  const other = otherAccount(link, me);
  if (!other) return entry;
  const friendIsMe = link.friendUserId === me;
  return mapPeople(entry, (id) => (id === other ? link.id : id === link.id && friendIsMe ? me : id));
}

/** The reverse, before saving: "the other person" becomes their account, so both phones read it the same way. */
export function entryForStore(entry: LedgerEntry, link: FriendLink): LedgerEntry {
  const other = otherAccount(link, entry.createdBy);
  return other ? mapPeople(entry, (id) => (id === link.id ? other : id)) : entry;
}

/** The token in a friend code ("F-" and 16 characters), or null for a group code, which is 16 characters. */
export function friendCode(input: string): string | null {
  const clean = input.toUpperCase().replace(/[\s-]/g, '');
  return /^F[0-9A-Z]{16}$/.test(clean) ? clean.slice(1) : null;
}
