import type { IdentityState, OutboxMutation } from '@divitap/core';
import type {
  BudgetRule,
  CaptureRecord,
  LedgerEntry,
  MerchantRule,
  NotificationDebugLogEntry,
  PersonalRecurring,
  RecurringRule,
} from '@divitap/core';
import type {
  DigestSettings,
  LocalBalanceLink,
  LocalConsentRecord,
  LocalFriend,
  LocalGroup,
  LocalGroupMember,
  LocalPersonalSpace,
  PendingPaymentRecord,
  PersonalEntryRecord,
} from '../data/localDb';
import type { MyProfile } from '../data/repository';
import type { AppLocale } from '../i18n';
import type { GateKey } from '../entitlements/usage';

export type MainTab = 'home' | 'groups' | 'friends' | 'personal' | 'settings';

export type Route =
  | { name: 'onboardingGuide' }
  | { name: 'welcome' }
  | { name: 'tabs'; tab: MainTab; focusedCaptureId?: string }
  | { name: 'importData' }
  | { name: 'auth'; initialMode?: 'signin' | 'create' | 'forgot'; linkExpired?: boolean; notice?: 'emailHalfway' | 'emailChanged' }
  | { name: 'setPassword' }
  | { name: 'captureOnboarding' }
  | { name: 'captureHealth' }
  | { name: 'receiptScan' }
  /** Null: All Profiles. */
  | { name: 'insights'; spaceId: string | null }
  | { name: 'paywall'; reason?: GateKey }
  | { name: 'playground' }
  | {
      name: 'addExpense';
      captureId?: string;
      prefillAmountMinor?: number;
      prefillCurrency?: string;
      prefillDescription?: string;
      defaultGroupId?: string;
      defaultFriendId?: string;
      initialShareScope?: 'group' | 'friend';
      editTarget?: LedgerEntry;
    }
  | { name: 'expenseDetail'; rootEntryId: string }
  | {
      name: 'settleUp';
      groupId?: string;
      friendId?: string;
      fromId?: string;
      toId?: string;
      suggestedAmountMinor?: number;
      currency?: string;
      /** Correcting this payment instead of recording a new one. */
      editTarget?: LedgerEntry;
    };

/** Last sync run that had a session: when, whether every push and pull worked, and the error if not. */
export interface LastSync {
  readonly atMs: number;
  readonly ok: boolean;
  readonly error: string | null;
}

export interface AppDataSnapshot {
  readonly currentUserId: string;
  /** Whose data this phone holds; 'other-account' pauses uploads (docs/architecture/sync/01-identity-migration.md). */
  readonly identityState: IdentityState;
  readonly currentUserName: string;
  readonly authEmail: string | null;
  /** False when the account signs in only through a provider such as Google. */
  readonly hasPassword: boolean;
  /** The new address while an email change waits for its confirmation. */
  readonly pendingEmail: string | null;
  readonly profile: MyProfile;
  /** Pictures other people share with this account, by user id. */
  readonly pictures: Readonly<Record<string, string>>;
  /** Downloaded group photos, by group id. */
  readonly groupPhotos: Readonly<Record<string, string>>;
  readonly groups: readonly LocalGroup[];
  readonly groupMembers: readonly LocalGroupMember[];
  /** People who left a group: only for naming them in past expenses, never offered in pickers. */
  readonly formerMembers: readonly LocalGroupMember[];
  readonly friends: readonly LocalFriend[];
  readonly ledgerEntries: readonly LedgerEntry[];
  readonly personalSpaces: readonly LocalPersonalSpace[];
  readonly personalEntries: readonly PersonalEntryRecord[];
  readonly consents: readonly LocalConsentRecord[];
  readonly allowlist: readonly string[];
  readonly pendingOutboxCount: number;
  readonly conflictOutboxCount: number;
  /** Edits the server refused because the row changed on another device (Design 2). */
  readonly conflictItems: readonly OutboxMutation[];
  /** Uploads that stopped retrying; Settings offers "Try again" (Design 5). */
  readonly failedItems: readonly OutboxMutation[];
  readonly lastSync: LastSync | null;
  readonly captures: readonly CaptureRecord[];
  readonly hasNotificationAccess: boolean;
  readonly isDebugBuild: boolean;
  readonly testPkgAllowed: boolean;
  readonly signedConfigVersion: number;
  readonly locale: AppLocale;
  readonly homeCurrency: string;
  readonly isBatteryExempt: boolean;
  readonly canDrawOverlays: boolean;
  readonly debugLogs: readonly NotificationDebugLogEntry[];
  readonly budgets: readonly BudgetRule[];
  readonly recurringRules: readonly RecurringRule[];
  readonly personalRecurring: readonly PersonalRecurring[];
  readonly merchantRules: readonly MerchantRule[];
  readonly balanceLinks: readonly LocalBalanceLink[];
  readonly digestSettings: DigestSettings;
  /** The private server copy of personal profiles and entries; off unless the person turned it on. */
  readonly personalSyncOn: boolean;
  /** Capture ids already filed into a profile (Personal "Where each payment goes"). */
  readonly routedCaptureIds: readonly string[];
  /** Hand-captured payments waiting for a profile (Personal "Captured Payments"). */
  readonly pendingPayments: readonly PendingPaymentRecord[];
  /** Captures filed with Personal in the Item box (not from their alert); they count toward the day's entries. */
  readonly boxPersonalIds: readonly string[];
}
