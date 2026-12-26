import type { LedgerEntry, PersonalEntryKind, SpaceKind } from '@divitap/core';



export interface LocalBalanceLink {
  readonly id: string;
  readonly shareToken: string;
  readonly groupId: string | null;
  readonly title: string;
  readonly currency: string;
  readonly summaryJson: string;
  readonly revokedAtMs: number | null;
  readonly createdAtMs: number;
}

export type GroupMode = 'standard' | 'household' | 'trip';

export interface LocalGroup {
  readonly id: string;
  readonly name: string;
  readonly createdBy: string;
  readonly groupMode: GroupMode;
  readonly tripCurrency: string | null;
  /** 'icon:<n>:<colour>', 'letter:<colour>', a photo path, or null for the letter. Read it with parseGroupLogo. */
  readonly logo: string | null;
  readonly archivedAt: number | null;
  /** The server no longer shows this group to you: you left or were removed. */
  readonly gone?: boolean;
  readonly createdAtMs: number;
}

export interface LocalGroupMember {
  readonly id: string;
  readonly groupId: string;
  readonly userId: string | null;
  readonly displayName: string;
  readonly role: 'owner' | 'member';
  readonly leftAtMs: number | null;
  readonly joinedAtMs: number;
}

export interface LocalFriend {
  readonly id: string;
  readonly ownerUserId: string;
  readonly friendUserId: string | null;
  readonly displayName: string;
  readonly placeholderEmail: string | null;
  readonly claimedAtMs: number | null;
  /** The owner's name, for the friend who linked their account to this row. */
  readonly ownerName?: string | null;
  readonly friendRemovedAtMs?: number | null;
  readonly createdAtMs: number;
}

export interface LocalPersonalSpace {
  readonly id: string;
  readonly ownerUserId: string;
  readonly name: string;
  readonly currency: string;
  readonly createdAtMs: number;
  /** Missing means standard. */
  readonly kind?: SpaceKind;
}

export interface PersonalEntryRecord {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly spaceId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly category: string;
  readonly merchant: string;
  readonly monthKey: string;
  readonly isReimbursable: boolean;
  readonly reimbursementStatus: 'none' | 'awaiting_payment' | 'reimbursed';
  readonly isMonthClosing: boolean;
  readonly createdAtMs: number;
  readonly kind?: 'expense' | 'income';
  readonly paidFrom?: string;
}

/** A payment captured by hand that has no profile yet. */
export interface PendingPaymentRecord {
  readonly id: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly merchant: string;
  readonly category: string;
  readonly monthKey: string;
  readonly createdAtMs: number;
  /** Missing means expense. */
  readonly kind?: PersonalEntryKind;
}

/** Marks sample rows; they are never uploaded. */
export const DEMO_PREFIX = 'demo-';

export interface LocalConsentRecord {
  readonly id: string;
  readonly userId: string;
  readonly consentType: string;
  readonly granted: boolean;
  readonly recordedAtMs: number;
}

/** The rows of one file import. They are uploaded together or not at all. */
export interface ImportBatchPayload {
  readonly groups: readonly LocalGroup[];
  readonly members: readonly LocalGroupMember[];
  readonly friends: readonly LocalFriend[];
  readonly entries: readonly LedgerEntry[];
}
