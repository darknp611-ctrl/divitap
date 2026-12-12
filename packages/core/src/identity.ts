import type { LedgerEntry } from './ledger';
import type { OutboxMutation } from './sync';

/** The user id the app writes before anyone signs in. */
export const LOCAL_PLACEHOLDER_USER_ID = 'local-me';

/** Records which signed-in account the on-device placeholder id belongs to. Set once, never re-pointed. */
export interface IdentityAlias {
  readonly localId: string;
  readonly userId: string;
}

/**
 * local: nobody has signed in on this phone yet.
 * linked: the placeholder belongs to the current user (signed in, or signed out after linking).
 * other-account: the signed-in account is not the one the phone's data belongs to.
 */
export type IdentityState = 'local' | 'linked' | 'other-account';

export interface CurrentIdentity {
  /** The id local data and new writes use. */
  readonly userId: string;
  readonly state: IdentityState;
  /** True when this sign-in should record the alias (first sign-in on this phone). */
  readonly shouldLink: boolean;
}

export function resolveParticipant(id: string, alias: IdentityAlias | null): string;
export function resolveParticipant(id: string | null, alias: IdentityAlias | null): string | null;
export function resolveParticipant(id: string | null, alias: IdentityAlias | null): string | null {
  return alias && id === alias.localId ? alias.userId : id;
}

/**
 * Decides whose data this phone shows. With another account signed in, the phone keeps showing the
 * data as the linked owner's, and the uploader skips it because its owner is not the session user.
 */
export function resolveCurrentIdentity(
  sessionUserId: string | null,
  alias: IdentityAlias | null
): CurrentIdentity {
  if (!sessionUserId) {
    return alias
      ? { userId: alias.userId, state: 'linked', shouldLink: false }
      : { userId: LOCAL_PLACEHOLDER_USER_ID, state: 'local', shouldLink: false };
  }
  if (!alias) return { userId: sessionUserId, state: 'linked', shouldLink: true };
  if (alias.userId === sessionUserId) return { userId: sessionUserId, state: 'linked', shouldLink: false };
  return { userId: alias.userId, state: 'other-account', shouldLink: false };
}

export function resolveLedgerEntry(entry: LedgerEntry, alias: IdentityAlias | null): LedgerEntry {
  if (!alias) return entry;
  return {
    ...entry,
    createdBy: resolveParticipant(entry.createdBy, alias),
    payers: entry.payers.map((p) => ({ ...p, participantId: resolveParticipant(p.participantId, alias) })),
    splits: entry.splits.map((s) => ({ ...s, participantId: resolveParticipant(s.participantId, alias) })),
  };
}

/** Resolves the named id fields (a string, null, or a list of ids) on every row. */
export function resolveIdFields<T extends object>(
  rows: readonly T[],
  fields: readonly (keyof T)[],
  alias: IdentityAlias | null
): T[] {
  if (!alias) return [...rows];
  return rows.map((row) => {
    const copy = { ...row } as Record<keyof T, unknown>;
    for (const field of fields) {
      const value = copy[field];
      if (typeof value === 'string') copy[field] = resolveParticipant(value, alias);
      else if (Array.isArray(value)) {
        copy[field] = value.map((v) => (typeof v === 'string' ? resolveParticipant(v, alias) : v));
      }
    }
    return copy as T;
  });
}

/**
 * Outbox items the server rejected only because they carried the placeholder id (Postgres 22P02,
 * "invalid input syntax for type uuid: \"local-me\""). Linking makes them uploadable, so they get one retry.
 */
export function outboxIdsToRetryAfterLinking(items: readonly OutboxMutation[]): string[] {
  return items
    .filter((o) => o.status === 'FAILED' && (o.lastError ?? '').includes(`"${LOCAL_PLACEHOLDER_USER_ID}"`))
    .map((o) => o.id);
}
