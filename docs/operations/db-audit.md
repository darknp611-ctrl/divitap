# Database audit (W5)

Date: 2026-12-20. Method: migrations 1-13 applied in order to a throwaway database (`w5_scratch`, Postgres 17, plain schema stubs as in `scripts/test-db.sh`), then catalog queries. Nothing was run against the hosted project. Migration 8 (`pg_cron`) cannot create the extension outside the `postgres` database, so the scratch run skipped it; its function was still created and tested.

## 1. RLS coverage (schema `divitap`)

| Table | RLS | Forced | Policies | Test |
|---|---|---|---|---|
| audit_log | yes | yes | insert, select | hardening, rls_and_ledger, second_user_attack |
| balance_share_links | yes | yes | owner (all) | rls_and_ledger, second_user_attack |
| blocked_inviters | yes | yes | owner (all) | blocked_inviters |
| budgets | yes | yes | owner (all) | rls_and_ledger, second_user_attack |
| consent_records | yes | yes | all | second_user_attack only |
| friends | yes | yes | insert, select, update | hardening, member_names, rls_and_ledger, second_user_attack |
| group_invites | yes | yes | select, delete (writes go through RPCs) | parent_first_and_invites, purge_invites |
| group_members | yes | yes | insert, select, update | several |
| groups | yes | yes | insert, select, update | several |
| invite_send_log | yes | yes | none (deny-all, no client grant) | purge_invites |
| ledger_entries | yes | yes | insert, select (no update/delete) | several |
| merchant_rules | yes | yes | owner (all) | rls_and_ledger, second_user_attack |
| personal_entries | yes | yes | all | rls_and_ledger, second_user_attack |
| personal_spaces | yes | yes | all | rls_and_ledger, second_user_attack |
| profiles | yes | yes | insert, select, update | several |
| recurring_expenses | yes | yes | insert, select, update | rls_and_ledger, second_user_attack |
| schema_health | yes | no | none | db_smoke |
| user_preferences | yes | yes | owner (all) | rls_and_ledger, second_user_attack |

"Test" lists the files that mention the table; the structural test below is what proves RLS on all of them.

Gaps found and closed:
- No test covered the schema as a whole, so a future table could ship without RLS. Added `supabase/tests/rls_structural_audit_test.sql`: RLS enabled and forced on every table, `anon` has no table privilege, a policy-less table has no client grant, every SECURITY DEFINER function pins `search_path`, `anon` may execute only an allow-list, and `anon` is refused on every table at run time. Verified it fails when a table without RLS is added.
- `consent_records` is only exercised by the second-user attack test (read/write across users). Low risk; a dedicated happy-path test is a nice-to-have.
- `schema_health` has RLS but not FORCE, and no client grant or policy. Harmless (one static row); exempted in the test.

## 2. SECURITY DEFINER audit

All 21 SECURITY DEFINER functions have `search_path = divitap, public`. `public` stays because some bodies may use extension helpers; `pg_temp` was not last, so a session could shadow an unqualified object with a temp one. Fix drafted as **`20261220000014_secdef_search_path_pg_temp.sql`** (sets `divitap, public, pg_temp` on all of them) with test `secdef_search_path_test.sql`. Tested on the scratch database only; **not applied to hosted**.

| Function(s) | Why DEFINER | Client access |
|---|---|---|
| accept_group_invite, accept_group_invite_by_id, decline_group_invite_by_id, block_inviter, create_group_invite, preview_invite_link, my_invitations, remove_my_phone | Invites span rows the caller cannot read under RLS (other people's groups/invites); each checks `auth.uid()` | authenticated |
| join_from_invite, delete_invites_for_account, purge_expired_invites, account_display_name, new_invite_token | Internal helpers; no client grant | none |
| delete_and_anonymize_account | Touches other users' references; first line requires `auth.uid() = target_uid` | authenticated |
| get_readonly_balance_link | Signed-out people read one share link by token; returns only title/currency/summary, only while not revoked or expired | **anon**, authenticated |
| is_group_member, group_is_empty, member_is_settled, assert_group_has_room | Used inside policies; reading `group_members` from a policy on `group_members` would recurse | authenticated (or none) |
| create_profile_for_new_user, check_group_room, check_ledger_target | Triggers; run for the inserting user and need to read other rows | not callable (trigger type) |

Justifications are read from the function bodies and call sites, not from author notes.

Non-definer functions (`bump_version`, `stamp_server_time`, `safe_label`, `invite_token_hash`, `normalize_invite_target`, guards and limit triggers) are pure or trigger functions; no search_path needed.

Findings, not fixed (need a decision):
1. **Share tokens are stored in plaintext** in `balance_share_links.share_token`, while invite tokens are hashed (`invite_token_hash`). A database leak would expose live read-only links. Medium; consider hashing in a later migration.
2. Functions keep PostgreSQL's default `EXECUTE` for PUBLIC unless revoked. The audit test proves `anon` has only the allow-listed ones; consider `ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` for future functions.

## 3. Migration discipline

- 13 migrations named `YYYYMMDDNNNNNN_name.sql`, strictly increasing, no duplicates. The new draft is number 14, dated 2026-12-20, after the last (2026-12-17).
- Migrations 1-3 use `IF NOT EXISTS`, 10 and 11 use `ADD COLUMN IF NOT EXISTS`; re-running most is safe. Migrations 3, 4 and 5 each redefine `delete_and_anonymize_account` with `CREATE OR REPLACE`, so the latest definition is the one that matters (see `rollbacks.md`).
- Migration 13 validates constraints and aborts if an old row violates them; the file says the hosted project was checked.
- Migration 8 depends on `pg_cron` (available on Supabase, skipped on plain Postgres).
- Rule going forward: one migration per change, a test in `supabase/tests/`, and a rollback note (see `rollbacks.md`). Do not edit applied migrations.

## 4. Test results (scratch database)

All 10 SQL test files pass (8 existing + 2 new) after migrations 1-14. `npm run test:db` itself was not run: it targets the user's running stack database, which was left untouched.
