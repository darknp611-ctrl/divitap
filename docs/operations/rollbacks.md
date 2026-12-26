# Rollbacks

## By layer

| Layer | How |
|---|---|
| Code | `git revert <merge-commit>` on a branch, open a PR. Never rewrite `main`. |
| OTA (EAS Update) | Republish the previous update to the same branch (see [`ota-updates.md`](ota-updates.md)) or point the channel at an older update. Native changes cannot roll back by OTA; ship a new build. |
| Supabase migration | Every migration needs a documented rollback file. Draft it, test it on a local database, then run it by hand after review. Never `db reset` on the hosted project. |
| App data | The ledger is append-only: fix a wrong record with a new correcting record, never delete history. |

## Migrations

Supabase migrations only go forward. A "rollback" is a **new** migration that undoes the change. Rule: every new migration carries a rollback note in its header; this file covers the existing ones. Written from reading the files; the rollback statements below were **not** each executed. Back up first (`scripts/db-backup.ps1`).

| # | Change | Reversible? | Rollback |
|---|---|---|---|
| 1 phase0_health | `schema_health` table | yes | Drop the table (only the db_smoke test uses it) |
| 2 phase1_foundation | Core tables, RLS, triggers (ledger append-only) | no, in practice | Restore from backup. Dropping tables destroys user data. |
| 3 phase2_launch | share links, budgets, merchant rules, recurring; 2 functions | data loss if dropped | Restore from backup; functions can be dropped |
| 4 phase4_insights_modes | `user_preferences`, redefines `delete_and_anonymize_account` | partly | Drop table (loses preferences); function: re-apply the migration 3 version |
| 5 api_grants_and_account_deletion | grants, anon execute on share-link reader, deletion function | yes | `REVOKE EXECUTE` from anon on the reader; re-apply previous function body |
| 6 rls_parent_ownership | Replaces 5 policies | yes | Re-create the previous policy definitions from migrations 2-3 |
| 7 parent_first_and_invites | invites tables/RPCs, new columns, version triggers | partly | Drop functions/triggers; columns hold data, keep them (additive) |
| 8 purge_expired_invites | function + daily `pg_cron` job | yes | `SELECT cron.unschedule('divitap-purge-expired-invites');` then drop the function |
| 9 member_names | functions, signup trigger, backfill of display names | partly | Drop trigger `trg_divitap_new_user_profile` on `auth.users`; restore function bodies from migration 7; the backfill is not undoable (and harmless) |
| 10 remove_friend | `friends.removed_at` | yes | Drop the column (un-hides removed friends) |
| 11 expense_category | `ledger_entries.category` | yes | Drop the column (loses categories; the ledger is append-only, so confirm first) |
| 12 integrity_and_equal_rights | constraints (NOT VALID), policies, triggers, RPC rewrites, indexes, `blocked_inviters`, `logo` | no (large) | Restore from backup, or revert policy by policy; constraints can be dropped by name |
| 13 validate_limits | `VALIDATE CONSTRAINT` | n/a | Nothing to undo; validation only checks existing rows |
| 14 secdef_search_path_pg_temp (draft) | search_path on DEFINER functions | yes | Loop in the file header sets `divitap, public` again |
| 15 (see the file) | Adds the `entitlements` table | yes while billing is off | Drop the table; the app reads no server plan yet |
| 16 (see the file) | Adds `kind` to personal spaces | yes | Drop the column; personal spaces stay on the phone, so no user data is lost |
| 17 audit_hardening | Hashes link tokens, closes the rejoin hole, tighter grants, indexes, `search_path` | no for the hashes | Old tokens cannot be read back: revoke the links and make new ones. Functions: re-create the bodies from migrations 7 and 12. Indexes: drop by name |
| 18 personal_sync | `kind` and `received_at` on personal tables, index, `delete_my_personal_data()` | yes | Turn the app switch off first (release), then drop the function, index and columns. Phones keep their own entries |
| 20 group_photos | Private `group-photos` bucket, four access rules, `can_use_group_photo()` | yes | Drop the four `group_photos_*` policies and the function; empty and remove the bucket through the Storage API. Groups fall back to their first letter |
| 21 settlement_disputes_personal_edits | `check_ledger_target()` accepts disputes and deletes of payments; trigger on `personal_entries` | yes | Re-create the function from migration 17, drop `personal_entries_touch_received` |
| 22 friend_links | `friend_invites`, two columns on `friends`, friend codes, wider read rule for 1:1 entries, Realtime on `ledger_entries` | partly | Re-create `ledger_select`, `ledger_insert`, `friends_insert`, `can_see_avatar` and `shared_avatars` from migrations 2, 12 and 19 (linked friends then stop seeing entries), drop the two functions and `friends_update_linked`, take the table out of `supabase_realtime`. Keep the columns: they hold who agreed to link |
| 23 play_purchases | Google Play purchases and two server-only functions | yes | Drop the two functions, then the table. Plans already given stay until they end |

## Procedure for a migration
1. Take a backup (`scripts/db-backup.ps1`) and note the time.
2. Reproduce the rollback on a scratch database (create it, apply migrations in order, apply the rollback, run `supabase/tests`).
3. Only then apply to hosted, in a new numbered migration file, never by editing history.
4. For app-breaking releases, prefer rolling back the app via EAS Update (`ota-updates.md`) first: it is faster and touches no data.
