import { detectDeviceDefaultCurrency, LOCAL_PLACEHOLDER_USER_ID } from '@divitap/core';
import { NO_PROFILE } from '../data/account';
import type { AppDataSnapshot } from '../types/navigation';

/** What the screens show before the phone's own data is read. */
export const LOCAL_USER_ID = LOCAL_PLACEHOLDER_USER_ID;
export const LOCAL_USER_NAME = 'You';

export const INITIAL_SNAPSHOT: AppDataSnapshot = {
  currentUserId: LOCAL_USER_ID,
  identityState: 'local',
  currentUserName: LOCAL_USER_NAME,
  authEmail: null,
  hasPassword: false,
  pendingEmail: null,
  profile: NO_PROFILE,
  pictures: {},
  groupPhotos: {},
  groups: [],
  groupMembers: [],
  formerMembers: [],
  friends: [],
  ledgerEntries: [],
  personalSpaces: [],
  personalEntries: [],
  consents: [],
  allowlist: [],
  pendingOutboxCount: 0,
  conflictOutboxCount: 0,
  conflictItems: [],
  failedItems: [],
  lastSync: null,
  captures: [],
  hasNotificationAccess: false,
  isDebugBuild: false,
  testPkgAllowed: false,
  signedConfigVersion: 0,
  locale: 'en',
  homeCurrency: detectDeviceDefaultCurrency(),
  isBatteryExempt: true,
  canDrawOverlays: false,
  debugLogs: [],
  budgets: [],
  recurringRules: [],
  personalRecurring: [],
  merchantRules: [],
  balanceLinks: [],
  digestSettings: { enabled: false, hour: 20 },
  personalSyncOn: false,
  routedCaptureIds: [],
  pendingPayments: [],
  boxPersonalIds: [],
};
