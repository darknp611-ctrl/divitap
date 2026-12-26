import {
  resolveLedgerEntry,
  resolveParticipant,
  type IdentityAlias,
  type LedgerEntry,
  type OutboxMutation,
} from '@divitap/core';
import type { ImportBatchPayload, LocalFriend, LocalGroup, LocalGroupMember, LocalPersonalSpace, PersonalEntryRecord } from './localDb';

/** What the uploader sends for one outbox item: an insert, or a versioned update of one row. */
export type ServerWrite =
  | { readonly kind: 'insert'; readonly table: string; readonly row: Record<string, unknown> }
  | { readonly kind: 'update'; readonly table: string; readonly id: string; readonly fields: Record<string, unknown> }
  /** The owner's own private rows: the last change wins, so there is no version to compare. */
  | { readonly kind: 'personal'; readonly table: string; readonly column: 'id' | 'idempotency_key'; readonly value: string; readonly fields: Record<string, unknown> | null }
  | { readonly kind: 'rpc'; readonly fn: 'import_batch'; readonly args: Record<string, unknown> };

export interface ServerRowContext {
  readonly sessionUserId: string;
  /** Your own member row carries this name, so other members don't see the offline default "You". */
  readonly sessionUserName: string;
  readonly alias: IdentityAlias | null;
  /** friend_link_id -> the other person's account, so 1:1 entries reach the friend (counterparty_user_id). */
  readonly friendUserIdById: ReadonlyMap<string, string | null>;
  /** Personal rows are sent only while their owner has turned personal sync on. */
  readonly personalSync?: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (ms: number | null | undefined): string | null => (ms == null ? null : new Date(ms).toISOString());
const realUserId = (id: string | null | undefined): string | null => (id && UUID.test(id) ? id : null);

/**
 * Maps one outbox item to its server write, or null when the row is not the session user's to upload
 * (written before linking, or this phone's data belongs to another account). Ids are resolved first
 * (Design 1).
 */
export function toServerWrite(item: OutboxMutation, ctx: ServerRowContext): ServerWrite | null {
  const { sessionUserId, alias } = ctx;
  switch (item.entityType) {
    case 'ledger_entry': {
      const e = resolveLedgerEntry(item.payload as LedgerEntry, alias);
      if (e.createdBy !== sessionUserId) return null;
      return {
        kind: 'insert',
        table: 'ledger_entries',
        row: {
          id: e.id,
          idempotency_key: e.idempotencyKey,
          entry_kind: e.kind,
          target_entry_id: e.targetEntryId ?? null,
          group_id: e.groupId ?? null,
          friend_link_id: e.friendLinkId ?? null,
          created_by: e.createdBy,
          counterparty_user_id: e.friendLinkId ? realUserId(ctx.friendUserIdById.get(e.friendLinkId)) : null,
          amount_minor: e.amountMinor,
          currency: e.currency,
          exchange_rate_micros: e.exchangeRateMicros,
          base_currency: e.baseCurrency ?? null,
          recurring_rule_id: e.recurringRuleId ?? null,
          category: e.category ?? null,
          split_type: e.splitType ?? null,
          payers_json: e.payers,
          splits_json: e.splits,
          description: e.description,
          version: e.version,
          created_at: iso(e.createdAtMs),
        },
      };
    }
    case 'group': {
      const g = item.payload as LocalGroup;
      const createdBy = resolveParticipant(g.createdBy, alias);
      if (createdBy !== sessionUserId) return null;
      return {
        kind: 'insert',
        table: 'groups',
        row: {
          id: g.id,
          name: g.name,
          created_by: createdBy,
          group_mode: g.groupMode,
          trip_currency: g.tripCurrency,
          archived_at: iso(g.archivedAt),
          created_at: iso(g.createdAtMs),
        },
      };
    }
    case 'group_member': {
      const m = item.payload as LocalGroupMember;
      // Only your own row carries a user id; everyone else is a placeholder until they accept an invite.
      const userId = resolveParticipant(m.userId, alias) === sessionUserId ? sessionUserId : null;
      return {
        kind: 'insert',
        table: 'group_members',
        row: {
          id: m.id,
          group_id: m.groupId,
          user_id: userId,
          display_name: userId ? ctx.sessionUserName : m.displayName,
          placeholder_name: userId ? null : m.displayName,
          role: userId ? m.role : 'member',
          left_at: iso(m.leftAtMs),
          joined_at: iso(m.joinedAtMs),
        },
      };
    }
    case 'friend': {
      const f = item.payload as LocalFriend;
      const owner = resolveParticipant(f.ownerUserId, alias);
      if (owner !== sessionUserId) return null;
      return {
        kind: 'insert',
        table: 'friends',
        row: {
          id: f.id,
          owner_user_id: owner,
          friend_user_id: realUserId(f.friendUserId),
          display_name: f.displayName,
          placeholder_email: f.placeholderEmail,
          claimed_at: iso(f.claimedAtMs),
          created_at: iso(f.createdAtMs),
        },
      };
    }
    case 'import_batch': {
      const b = item.payload as ImportBatchPayload;
      const rows = (entityType: OutboxMutation['entityType'], items: readonly unknown[]) =>
        items.map((payload) => {
          const write = toServerWrite({ ...item, entityType, payload }, ctx);
          return write?.kind === 'insert' ? write.row : null;
        });
      const payload = {
        groups: rows('group', b.groups),
        members: rows('group_member', b.members),
        friends: rows('friend', b.friends),
        entries: rows('ledger_entry', b.entries),
      };
      // One row that is not this user's means the whole batch waits, never a part of it.
      if (Object.values(payload).some((list) => list.includes(null))) return null;
      return { kind: 'rpc', fn: 'import_batch', args: { payload } };
    }
    case 'group_update': {
      const p = item.payload as { name?: string; logo?: string | null; groupMode?: string; tripCurrency?: string | null; archivedAt?: number | null };
      return update('groups', item.entityId, {
        name: p.name,
        logo: p.logo,
        group_mode: p.groupMode,
        trip_currency: p.tripCurrency,
        archived_at: p.archivedAt === undefined ? undefined : iso(p.archivedAt),
      });
    }
    case 'group_member_update': {
      const p = item.payload as { leftAtMs?: number };
      return update('group_members', item.entityId, { left_at: p.leftAtMs === undefined ? undefined : iso(p.leftAtMs) });
    }
    case 'friend_update': {
      const p = item.payload as { placeholderEmail?: string | null; claimedAtMs?: number; removedAtMs?: number; friendRemovedAtMs?: number };
      return update('friends', item.entityId, {
        placeholder_email: p.placeholderEmail,
        claimed_at: p.claimedAtMs === undefined ? undefined : iso(p.claimedAtMs),
        removed_at: p.removedAtMs === undefined ? undefined : iso(p.removedAtMs),
        friend_removed_at: p.friendRemovedAtMs === undefined ? undefined : iso(p.friendRemovedAtMs),
      });
    }
    case 'personal_space': {
      const s = item.payload as LocalPersonalSpace;
      if (!ctx.personalSync || resolveParticipant(s.ownerUserId, alias) !== sessionUserId) return null;
      return {
        kind: 'insert',
        table: 'personal_spaces',
        row: { id: s.id, owner_user_id: sessionUserId, name: s.name, currency: s.currency, kind: s.kind ?? 'standard', created_at: iso(s.createdAtMs) },
      };
    }
    case 'personal_entry_update': {
      const e = item.payload as PersonalEntryRecord;
      if (!ctx.personalSync) return null;
      // By its key: an entry made from a capture has another id on the server.
      return {
        kind: 'personal',
        table: 'personal_entries',
        column: 'idempotency_key',
        value: e.idempotencyKey,
        fields: { amount_minor: e.amountMinor, merchant: e.merchant, is_reimbursable: e.isReimbursable, reimbursement_status: e.reimbursementStatus },
      };
    }
    case 'personal_entry_delete':
      if (!ctx.personalSync) return null;
      return { kind: 'personal', table: 'personal_entries', column: 'idempotency_key', value: item.entityId, fields: null };
    case 'personal_space_delete':
      if (!ctx.personalSync) return null;
      return { kind: 'personal', table: 'personal_spaces', column: 'id', value: item.entityId, fields: null };
    case 'personal_entry': {
      const e = item.payload as PersonalEntryRecord;
      if (!ctx.personalSync) return null;
      return {
        kind: 'insert',
        table: 'personal_entries',
        row: {
          // Entries made from a capture have no UUID; the server gives one and recognises repeats by the key.
          ...(UUID.test(e.id) ? { id: e.id } : {}),
          idempotency_key: e.idempotencyKey,
          space_id: e.spaceId,
          owner_user_id: sessionUserId,
          amount_minor: e.amountMinor,
          currency: e.currency,
          category: e.category,
          merchant: e.merchant,
          month_key: e.monthKey,
          is_reimbursable: e.isReimbursable,
          reimbursement_status: e.reimbursementStatus,
          is_month_closing: e.isMonthClosing,
          kind: e.kind ?? 'expense',
          paid_from: e.paidFrom ?? null,
          created_at: iso(e.createdAtMs),
        },
      };
    }
  }
}

function update(table: string, id: string, fields: Record<string, unknown>): ServerWrite {
  const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  return { kind: 'update', table, id, fields: set };
}
