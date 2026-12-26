-- Personal expenses and earnings stay with their owner and never reach a group balance or a debt.
-- Runs as the app does (role "authenticated" with a JWT). Rolled back at the end.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('a0000000-0000-0000-0000-00000000001a', 'personal-a@example.com'),
  ('b0000000-0000-0000-0000-00000000001b', 'personal-b@example.com')
ON CONFLICT (id) DO NOTHING;

-- A and B share a group, so any leak through membership would show here.
INSERT INTO divitap.groups (id, name, created_by) VALUES ('a2000000-0000-0000-0000-00000000001a', 'Flat', 'a0000000-0000-0000-0000-00000000001a');
INSERT INTO divitap.group_members (id, group_id, user_id, role) VALUES
  ('a3000000-0000-0000-0000-00000000001a', 'a2000000-0000-0000-0000-00000000001a', 'a0000000-0000-0000-0000-00000000001a', 'owner'),
  ('b3000000-0000-0000-0000-00000000001b', 'a2000000-0000-0000-0000-00000000001a', 'b0000000-0000-0000-0000-00000000001b', 'member');
CREATE TEMP TABLE ledger_before AS SELECT count(*) AS n FROM divitap.ledger_entries;

CREATE FUNCTION pg_temp.check_that(label TEXT, ok BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', label; END IF;
END $$;
CREATE FUNCTION pg_temp.expect_refused(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
  BEGIN
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR check_violation OR foreign_key_violation THEN RETURN;
  END;
  IF n > 0 THEN RAISE EXCEPTION 'NOT REFUSED: % (% rows)', label, n; END IF;
END $$;

-- A stores a profile, an expense and an earning. The entry id is left to the server.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000001a","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000001a', true);
INSERT INTO divitap.personal_spaces (id, owner_user_id, name, currency)
  VALUES ('a5000000-0000-0000-0000-00000000001a', 'a0000000-0000-0000-0000-00000000001a', 'Wallet', 'CAD');
INSERT INTO divitap.personal_entries (idempotency_key, space_id, owner_user_id, amount_minor, currency, category, merchant, month_key, kind) VALUES
  ('p-1', 'a5000000-0000-0000-0000-00000000001a', 'a0000000-0000-0000-0000-00000000001a', 450, 'CAD', 'Dining', 'Cafe', '2026-12', 'expense'),
  ('p-2', 'a5000000-0000-0000-0000-00000000001a', 'a0000000-0000-0000-0000-00000000001a', 250000, 'CAD', 'Salary', 'Employer', '2026-12', 'income');
INSERT INTO divitap.personal_entries (idempotency_key, space_id, owner_user_id, amount_minor, currency, month_key)
  VALUES ('p-3', 'a5000000-0000-0000-0000-00000000001a', 'a0000000-0000-0000-0000-00000000001a', 100, 'CAD', '2026-12');
SELECT pg_temp.check_that('A reads both kinds back', (SELECT array_agg(kind ORDER BY idempotency_key) = ARRAY['expense', 'income', 'expense'] FROM divitap.personal_entries));
SELECT pg_temp.check_that('the server stamps arrival time', (SELECT bool_and(received_at IS NOT NULL) FROM divitap.personal_entries));
SELECT pg_temp.expect_refused('an unknown kind', $q$INSERT INTO divitap.personal_entries (idempotency_key, space_id, owner_user_id, amount_minor, currency, month_key, kind)
  VALUES ('p-4', 'a5000000-0000-0000-0000-00000000001a', 'a0000000-0000-0000-0000-00000000001a', 1, 'CAD', '2026-12', 'transfer')$q$);
SELECT pg_temp.check_that('no ledger row appeared for A', (SELECT count(*) FROM divitap.ledger_entries WHERE group_id = 'a2000000-0000-0000-0000-00000000001a') = 0);

-- B is in the same group and still sees and changes nothing.
SELECT set_config('request.jwt.claims', '{"sub":"b0000000-0000-0000-0000-00000000001b","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-00000000001b', true);
SELECT pg_temp.check_that('B sees no entries of A', (SELECT count(*) FROM divitap.personal_entries) = 0);
SELECT pg_temp.check_that('B sees no profiles of A', (SELECT count(*) FROM divitap.personal_spaces) = 0);
SELECT pg_temp.expect_refused('B adds an entry in A''s profile', $q$INSERT INTO divitap.personal_entries (idempotency_key, space_id, owner_user_id, amount_minor, currency, month_key)
  VALUES ('x-1', 'a5000000-0000-0000-0000-00000000001a', 'b0000000-0000-0000-0000-00000000001b', 1, 'CAD', '2026-12')$q$);
SELECT pg_temp.expect_refused('B writes as A', $q$INSERT INTO divitap.personal_entries (idempotency_key, space_id, owner_user_id, amount_minor, currency, month_key)
  VALUES ('x-2', 'a5000000-0000-0000-0000-00000000001a', 'a0000000-0000-0000-0000-00000000001a', 1, 'CAD', '2026-12')$q$);
SELECT pg_temp.expect_refused('B changes A''s entries', $q$UPDATE divitap.personal_entries SET kind = 'expense'$q$);
SELECT pg_temp.expect_refused('B deletes A''s entries', $q$DELETE FROM divitap.personal_entries$q$);
SELECT divitap.delete_my_personal_data();

-- B's deletion did not touch A; A's own deletion removes only A's personal rows.
RESET ROLE;
SELECT pg_temp.check_that('B''s delete left A alone', (SELECT count(*) FROM divitap.personal_entries WHERE owner_user_id = 'a0000000-0000-0000-0000-00000000001a') = 3);
INSERT INTO divitap.personal_spaces (id, owner_user_id, name, currency)
  VALUES ('b5000000-0000-0000-0000-00000000001b', 'b0000000-0000-0000-0000-00000000001b', 'B wallet', 'CAD');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000001a","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000001a', true);
SELECT divitap.delete_my_personal_data();
RESET ROLE;
SELECT pg_temp.check_that('A''s rows are gone', (SELECT count(*) FROM divitap.personal_entries WHERE owner_user_id = 'a0000000-0000-0000-0000-00000000001a')
  + (SELECT count(*) FROM divitap.personal_spaces WHERE owner_user_id = 'a0000000-0000-0000-0000-00000000001a') = 0);
SELECT pg_temp.check_that('B''s profile is still there', EXISTS (SELECT 1 FROM divitap.personal_spaces WHERE id = 'b5000000-0000-0000-0000-00000000001b'));
SELECT pg_temp.check_that('the group is still there', EXISTS (SELECT 1 FROM divitap.groups WHERE id = 'a2000000-0000-0000-0000-00000000001a'));
SELECT pg_temp.check_that('the ledger never changed', (SELECT count(*) FROM divitap.ledger_entries) = (SELECT n FROM ledger_before));

-- Structure: nothing links personal rows to the shared ledger, now or by a later accident.
SELECT pg_temp.check_that('no foreign key joins personal tables to groups, friends or the ledger', NOT EXISTS (
  SELECT 1 FROM pg_constraint c
  WHERE c.contype = 'f'
    AND ((c.conrelid IN ('divitap.personal_entries'::regclass, 'divitap.personal_spaces'::regclass)
          AND c.confrelid IN ('divitap.groups'::regclass, 'divitap.friends'::regclass, 'divitap.ledger_entries'::regclass))
      OR (c.confrelid IN ('divitap.personal_entries'::regclass, 'divitap.personal_spaces'::regclass)
          AND c.conrelid IN ('divitap.groups'::regclass, 'divitap.friends'::regclass, 'divitap.ledger_entries'::regclass)))));
SELECT pg_temp.check_that('only the two deletion functions mention personal rows', NOT EXISTS (
  SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'divitap'::regnamespace AND p.prosrc ~ 'personal_(entries|spaces)'
    AND p.proname NOT IN ('delete_and_anonymize_account', 'delete_my_personal_data')));
SELECT pg_temp.check_that('the deletion runs with the caller''s rights', (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'divitap.delete_my_personal_data()'::regprocedure));
SELECT pg_temp.check_that('signed-out callers cannot use it', NOT has_function_privilege('anon', 'divitap.delete_my_personal_data()', 'EXECUTE'));
SELECT pg_temp.check_that('signed-out callers cannot read personal rows', NOT has_table_privilege('anon', 'divitap.personal_entries', 'SELECT'));

ROLLBACK;
