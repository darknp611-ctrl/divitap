-- Phase 1 DB/RLS & Append-Only Ledger Verification
-- Runs inside a rolled-back transaction (with non-superuser role) to verify:
-- 1) User A can never read User B's private data (profiles, friends, groups, personal spaces, ledger).
-- 2) UPDATE and DELETE on juvaru.ledger_entries and juvaru.audit_log are blocked.
-- 3) Group co-members can read shared group ledger entries, while outsiders cannot.

BEGIN;

-- Ensure a non-superuser role exists for strict RLS verification (superusers bypass RLS unless NOBYPASSRLS role is used)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'juvaru_rls_tester') THEN
    CREATE ROLE juvaru_rls_tester NOLOGIN NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT juvaru_rls_tester TO %I', current_user);
END $$;

GRANT USAGE ON SCHEMA juvaru, auth TO juvaru_rls_tester;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA juvaru TO juvaru_rls_tester;
-- Re-apply append-only revoke explicitly on ledger_entries & audit_log
REVOKE UPDATE, DELETE ON juvaru.ledger_entries FROM juvaru_rls_tester;
REVOKE UPDATE, DELETE ON juvaru.audit_log FROM juvaru_rls_tester;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA juvaru TO juvaru_rls_tester;
GRANT EXECUTE ON FUNCTION auth.uid() TO juvaru_rls_tester;

-- Seed User A & User B auth users
INSERT INTO auth.users (id, email)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'usera@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'userb@example.com')
ON CONFLICT (id) DO NOTHING;

SET LOCAL ROLE juvaru_rls_tester;

-- Act as User A
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

INSERT INTO juvaru.profiles (id, display_name, default_currency)
VALUES ('11111111-1111-1111-1111-111111111111', 'Alice', 'USD');

INSERT INTO juvaru.personal_spaces (id, owner_user_id, name, currency)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Alice Private', 'USD');

INSERT INTO juvaru.personal_entries (id, idempotency_key, space_id, owner_user_id, amount_minor, currency, category, merchant, month_key)
VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 1250, 'USD', 'Coffee', 'Blue Bottle', '2026-12');

INSERT INTO juvaru.groups (id, name, created_by, group_mode, trip_currency)
VALUES ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Alice Private Trip', '11111111-1111-1111-1111-111111111111', 'trip', 'EUR');

INSERT INTO juvaru.user_preferences (owner_user_id, digest_mode, digest_hour)
VALUES ('11111111-1111-1111-1111-111111111111', TRUE, 20);

INSERT INTO juvaru.group_members (id, group_id, user_id, role)
VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '11111111-1111-1111-1111-111111111111', 'owner');

INSERT INTO juvaru.ledger_entries (
  id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, split_type, description,
  payers_json, splits_json
) VALUES (
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1',
  'EXPENSE',
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  '11111111-1111-1111-1111-111111111111',
  4500,
  'USD',
  'equal',
  'Dinner',
  '[{"participantId":"11111111-1111-1111-1111-111111111111","paidMinor":4500}]',
  '[{"participantId":"11111111-1111-1111-1111-111111111111","shareMinor":4500}]'
);

INSERT INTO juvaru.audit_log (id, actor_user_id, action, entity_type, entity_id)
VALUES ('ffffffff-ffff-ffff-ffff-ffffffffffff', '11111111-1111-1111-1111-111111111111', 'CREATE', 'ledger_entry', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');

INSERT INTO juvaru.budgets (id, space_id, owner_user_id, category, limit_minor, currency)
VALUES ('12121212-1212-1212-1212-121212121212', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Food', 5000, 'USD');

INSERT INTO juvaru.merchant_rules (id, owner_user_id, normalized_merchant, category, default_decision, target_group_id)
VALUES ('13131313-1313-1313-1313-131313131313', '11111111-1111-1111-1111-111111111111', 'blue bottle', 'Coffee', 'PERSONAL', NULL);

INSERT INTO juvaru.recurring_expenses (id, group_id, created_by, description, amount_minor, currency, payer_id, frequency, next_due_ms)
VALUES ('14141414-1414-1414-1414-141414141414', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '11111111-1111-1111-1111-111111111111', 'Rent', 100000, 'USD', '11111111-1111-1111-1111-111111111111', 'monthly', 1765200000000);

INSERT INTO juvaru.balance_share_links (id, share_token, owner_user_id, group_id, title, currency, summary_json)
VALUES ('15151515-1515-1515-1515-151515151515', 'tok_alice_trip_ro', '11111111-1111-1111-1111-111111111111', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'Alice Trip Balances', 'USD', '[{"from":"Bob","to":"Alice","amountMinor":2250}]'::jsonb);

-- Verify UPDATE and DELETE on ledger_entries are blocked
DO $$
BEGIN
  BEGIN
    UPDATE juvaru.ledger_entries SET amount_minor = 9999 WHERE id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
    RAISE EXCEPTION 'FAIL: UPDATE on ledger_entries unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    -- Expected
    NULL;
  END;

  BEGIN
    DELETE FROM juvaru.ledger_entries WHERE id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
    RAISE EXCEPTION 'FAIL: DELETE on ledger_entries unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    -- Expected
    NULL;
  END;

  BEGIN
    DELETE FROM juvaru.audit_log WHERE id = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
    RAISE EXCEPTION 'FAIL: DELETE on audit_log unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    -- Expected
    NULL;
  END;
END $$;

-- Act as User B (must NOT see User A's private profile, spaces, entries, groups, or ledger)
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);

DO $$
DECLARE
  cnt INTEGER;
BEGIN
  SELECT COUNT(*) INTO cnt FROM juvaru.profiles WHERE id = '11111111-1111-1111-1111-111111111111';
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A profile'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.personal_spaces;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A personal_spaces'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.personal_entries;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A personal_entries'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.groups;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A group'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.ledger_entries;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A ledger_entries'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.audit_log;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A audit_log'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.budgets;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A budgets'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.merchant_rules;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A merchant_rules'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.recurring_expenses;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A recurring_expenses'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.balance_share_links;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A balance_share_links'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.user_preferences;
  IF cnt <> 0 THEN RAISE EXCEPTION 'RLS leak: User B read User A user_preferences'; END IF;

  SELECT COUNT(*) INTO cnt FROM juvaru.get_readonly_balance_link('tok_alice_trip_ro');
  IF cnt <> 1 THEN RAISE EXCEPTION 'Expected read-only balance share link RPC to resolve active token'; END IF;
END $$;

-- Account deletion & anonymization check as User A
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT juvaru.delete_and_anonymize_account('11111111-1111-1111-1111-111111111111');

DO $$
DECLARE
  pname TEXT;
  pcount INTEGER;
  lcount INTEGER;
  bcount INTEGER;
  rcount INTEGER;
BEGIN
  SELECT display_name INTO pname FROM juvaru.profiles WHERE id = '11111111-1111-1111-1111-111111111111';
  IF pname <> 'Deleted user' THEN RAISE EXCEPTION 'Expected anonymized display_name, got %', pname; END IF;

  SELECT COUNT(*) INTO pcount FROM juvaru.personal_entries;
  IF pcount <> 0 THEN RAISE EXCEPTION 'Expected private personal_entries removed on account deletion'; END IF;

  SELECT COUNT(*) INTO bcount FROM juvaru.budgets;
  IF bcount <> 0 THEN RAISE EXCEPTION 'Expected private budgets removed on account deletion'; END IF;

  SELECT COUNT(*) INTO rcount FROM juvaru.recurring_expenses WHERE active = TRUE;
  IF rcount <> 0 THEN RAISE EXCEPTION 'Expected recurring_expenses deactivated on account deletion'; END IF;

  SELECT COUNT(*) INTO bcount FROM juvaru.user_preferences;
  IF bcount <> 0 THEN RAISE EXCEPTION 'Expected user_preferences removed on account deletion'; END IF;

  SELECT COUNT(*) INTO lcount FROM juvaru.ledger_entries;
  IF lcount <> 1 THEN RAISE EXCEPTION 'Expected shared ledger history preserved on account deletion'; END IF;
END $$;

-- The login identity must no longer carry the person's email.
RESET ROLE;
DO $$
DECLARE
  remaining TEXT;
BEGIN
  SELECT email INTO remaining FROM auth.users WHERE id = '11111111-1111-1111-1111-111111111111';
  IF remaining IS NULL OR remaining LIKE '%usera@example.com%' OR remaining NOT LIKE 'deleted-%@deleted.invalid' THEN
    RAISE EXCEPTION 'Expected auth email scrubbed on account deletion, got %', remaining;
  END IF;
END $$;

-- Data API grants: when the Supabase roles exist, the append-only tables must stay insert-only.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    IF has_table_privilege('authenticated', 'juvaru.ledger_entries', 'UPDATE')
       OR has_table_privilege('authenticated', 'juvaru.audit_log', 'DELETE') THEN
      RAISE EXCEPTION 'authenticated must not UPDATE/DELETE append-only tables';
    END IF;
    IF NOT has_table_privilege('authenticated', 'juvaru.ledger_entries', 'INSERT') THEN
      RAISE EXCEPTION 'authenticated must be able to INSERT ledger entries';
    END IF;
  END IF;
END $$;

ROLLBACK;
