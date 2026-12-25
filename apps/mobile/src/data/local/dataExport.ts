import { listFormerLocalGroupMembers, listLocalFriends, listLocalGroupMembers, listLocalGroups } from './groups';
import { listLocalLedgerEntries } from './ledger';
import { listLocalBalanceLinks } from './links';
import { listAllOutbox } from './outbox';
import { listLocalPersonalEntries, listLocalPersonalRecurring, listLocalPersonalSpaces, listPendingPayments, listRoutedCaptureIds } from './personal';
import { listLocalBudgets, listLocalMerchantRules, listLocalRecurringRules } from './planning';
import { getLocalDb, inTransaction } from './schema';
import { listLocalConsents } from './settings';

export async function exportAllLocalData(): Promise<string> {
  const [
    groups,
    members,
    formerMembers,
    friends,
    ledger,
    spaces,
    personal,
    consents,
    outbox,
    budgets,
    recurringRules,
    merchantRules,
    balanceLinks,
    captureRoutes,
    pendingPayments,
    personalRecurring,
  ] = await Promise.all([
    listLocalGroups(),
    listLocalGroupMembers(),
    listFormerLocalGroupMembers(),
    listLocalFriends(),
    listLocalLedgerEntries(),
    listLocalPersonalSpaces(),
    listLocalPersonalEntries(),
    listLocalConsents(),
    listAllOutbox(),
    listLocalBudgets(),
    listLocalRecurringRules(),
    listLocalMerchantRules(),
    listLocalBalanceLinks(),
    listRoutedCaptureIds(),
    listPendingPayments(),
    listLocalPersonalRecurring(),
  ]);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      groups,
      members,
      formerMembers,
      friends,
      ledger,
      personalSpaces: spaces,
      personalEntries: personal,
      personalRecurring,
      budgets,
      recurringRules,
      merchantRules,
      balanceLinks,
      captureRoutes,
      pendingPayments,
      consents,
      outbox,
    },
    null,
    2
  );
}

export async function deleteAndAnonymizeLocalData(): Promise<void> {
  const db = await getLocalDb();
  await inTransaction(db, async () => {
    await db.execAsync(`
      DELETE FROM local_personal_entries;
      DELETE FROM local_personal_spaces;
      DELETE FROM local_personal_recurring;
      DELETE FROM local_budgets;
      DELETE FROM local_merchant_rules;
      DELETE FROM local_balance_links;
      DELETE FROM local_capture_inbox;
      DELETE FROM local_capture_routes;
      DELETE FROM local_pending_payments;
      UPDATE local_recurring_rules SET active = 0;
      DELETE FROM local_consent_records;
      DELETE FROM local_friends;
      UPDATE local_group_members SET display_name = 'Deleted user', user_id = NULL WHERE role = 'owner';
      DELETE FROM local_identity;
      DELETE FROM sync_outbox;
      DELETE FROM local_app_settings WHERE key LIKE 'my_profile_%' OR key LIKE 'shared_pictures_%' OR key IN ('group_photos', 'server_tier');
    `);
  });
}
