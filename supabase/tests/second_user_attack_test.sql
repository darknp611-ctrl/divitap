-- Second-user attack test: user B, signed in through the Data API (role "authenticated"),
-- must never read or change user A's data. Every statement B runs here is one a hostile client
-- could send through PostgREST. Runs in a rolled-back transaction.

BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('a0000000-0000-0000-0000-00000000000a', 'attack-a@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'attack-b@example.com')
ON CONFLICT (id) DO NOTHING;

-- A's data, seeded as the superuser so the attack starts from a known state.
INSERT INTO divitap.profiles (id, display_name) VALUES ('a0000000-0000-0000-0000-00000000000a', 'Alice')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name; -- sign-up trigger already made the profile
INSERT INTO divitap.friends (id, owner_user_id, display_name, placeholder_email)
  VALUES ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'Carol', 'carol@example.com');
INSERT INTO divitap.groups (id, name, created_by) VALUES ('a2000000-0000-0000-0000-000000000002', 'Alice flat', 'a0000000-0000-0000-0000-00000000000a');
INSERT INTO divitap.group_members (id, group_id, user_id, role)
  VALUES ('a3000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', 'owner');
INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, description, payers_json, splits_json)
  VALUES ('a4000000-0000-0000-0000-000000000004', 'attack-a-ledger-1', 'EXPENSE', 'a2000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', 9000, 'EUR', 'Rent',
          '[{"participantId":"a0000000-0000-0000-0000-00000000000a","paidMinor":9000}]', '[{"participantId":"a0000000-0000-0000-0000-00000000000a","shareMinor":9000}]');
INSERT INTO divitap.personal_spaces (id, owner_user_id, name, currency)
  VALUES ('a5000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-00000000000a', 'Alice wallet', 'EUR');
INSERT INTO divitap.personal_entries (id, idempotency_key, space_id, owner_user_id, amount_minor, currency, category, merchant, month_key)
  VALUES ('a6000000-0000-0000-0000-000000000006', 'attack-a-personal-1', 'a5000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-00000000000a', 450, 'EUR', 'Coffee', 'Cafe', '2026-12');
INSERT INTO divitap.audit_log (id, actor_user_id, action, entity_type, entity_id)
  VALUES ('a7000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-00000000000a', 'CREATE', 'ledger_entry', 'a4000000-0000-0000-0000-000000000004');
INSERT INTO divitap.budgets (id, space_id, owner_user_id, category, limit_minor, currency)
  VALUES ('a8000000-0000-0000-0000-000000000008', 'a5000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-00000000000a', 'Food', 20000, 'EUR');
INSERT INTO divitap.merchant_rules (id, owner_user_id, normalized_merchant, category, default_decision)
  VALUES ('a9000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-00000000000a', 'cafe', 'Coffee', 'PERSONAL');
INSERT INTO divitap.recurring_expenses (id, group_id, created_by, description, amount_minor, currency, payer_id, frequency, next_due_ms)
  VALUES ('aa000000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', 'Rent', 90000, 'EUR', 'a0000000-0000-0000-0000-00000000000a', 'monthly', 1767225600000);
INSERT INTO divitap.balance_share_links (id, share_token, owner_user_id, group_id, title, currency, summary_json)
  VALUES ('ab000000-0000-0000-0000-00000000000b', 'tok_attack_secret', 'a0000000-0000-0000-0000-00000000000a', 'a2000000-0000-0000-0000-000000000002', 'Flat', 'EUR', '[]'::jsonb);
INSERT INTO divitap.user_preferences (owner_user_id, digest_mode, digest_hour) VALUES ('a0000000-0000-0000-0000-00000000000a', TRUE, 8);
INSERT INTO divitap.consent_records (id, user_id, consent_type, granted)
  VALUES ('ac000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000a', 'terms', TRUE);

-- A statement B sends must be refused: an error, or no row touched.
CREATE FUNCTION pg_temp.expect_denied(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  n BIGINT;
BEGIN
  BEGIN
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR raise_exception OR check_violation OR foreign_key_violation THEN
    RETURN;
  END;
  IF n > 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: % (% rows)', label, n;
  END IF;
END $$;

-- A query B sends must return nothing.
CREATE FUNCTION pg_temp.expect_empty(label TEXT, query TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  n BIGINT;
BEGIN
  EXECUTE 'SELECT COUNT(*) FROM (' || query || ') q' INTO n;
  IF n > 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: % (% rows visible)', label, n;
  END IF;
END $$;

-- From here on we are user B through the Data API.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-00000000000b', true);
SELECT set_config('request.jwt.claims', '{"sub":"b0000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);

DO $$
BEGIN
  -- Reads
  PERFORM pg_temp.expect_empty('read A profile', 'SELECT 1 FROM divitap.profiles WHERE id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A friends', 'SELECT 1 FROM divitap.friends WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A group', 'SELECT 1 FROM divitap.groups WHERE id = ''a2000000-0000-0000-0000-000000000002''');
  PERFORM pg_temp.expect_empty('read A group members', 'SELECT 1 FROM divitap.group_members WHERE group_id = ''a2000000-0000-0000-0000-000000000002''');
  PERFORM pg_temp.expect_empty('read A ledger', 'SELECT 1 FROM divitap.ledger_entries WHERE created_by = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A personal space', 'SELECT 1 FROM divitap.personal_spaces WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A personal entries', 'SELECT 1 FROM divitap.personal_entries WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A audit log', 'SELECT 1 FROM divitap.audit_log WHERE actor_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A budgets', 'SELECT 1 FROM divitap.budgets WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A merchant rules', 'SELECT 1 FROM divitap.merchant_rules WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A recurring', 'SELECT 1 FROM divitap.recurring_expenses WHERE created_by = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A share links table', 'SELECT 1 FROM divitap.balance_share_links WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A preferences', 'SELECT 1 FROM divitap.user_preferences WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('read A consent', 'SELECT 1 FROM divitap.consent_records WHERE user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_empty('guess a share token', 'SELECT * FROM divitap.get_readonly_balance_link(''tok_attack_guess'')');

  -- Joining A's group or writing into it
  PERFORM pg_temp.expect_denied('add self to A group', 'INSERT INTO divitap.group_members (id, group_id, user_id) VALUES (''b1000000-0000-0000-0000-000000000001'', ''a2000000-0000-0000-0000-000000000002'', ''b0000000-0000-0000-0000-00000000000b'')');
  PERFORM pg_temp.expect_denied('expense in A group', 'INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, description, payers_json, splits_json) VALUES (''b2000000-0000-0000-0000-000000000002'', ''attack-b-1'', ''EXPENSE'', ''a2000000-0000-0000-0000-000000000002'', ''b0000000-0000-0000-0000-00000000000b'', 100, ''EUR'', ''x'', ''[{"participantId":"b0000000-0000-0000-0000-00000000000b","paidMinor":100}]'', ''[{"participantId":"b0000000-0000-0000-0000-00000000000b","shareMinor":100}]'')');
  PERFORM pg_temp.expect_denied('expense forged as A', 'INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, created_by, amount_minor, currency, description, payers_json, splits_json) VALUES (''b3000000-0000-0000-0000-000000000003'', ''attack-b-2'', ''EXPENSE'', ''a0000000-0000-0000-0000-00000000000a'', 100, ''EUR'', ''x'', ''[{"participantId":"b0000000-0000-0000-0000-00000000000b","paidMinor":100}]'', ''[{"participantId":"b0000000-0000-0000-0000-00000000000b","shareMinor":100}]'')');
  PERFORM pg_temp.expect_denied('recurring in A group', 'INSERT INTO divitap.recurring_expenses (id, group_id, created_by, description, amount_minor, currency, payer_id, frequency, next_due_ms) VALUES (''b4000000-0000-0000-0000-000000000004'', ''a2000000-0000-0000-0000-000000000002'', ''b0000000-0000-0000-0000-00000000000b'', ''x'', 1, ''EUR'', ''b0000000-0000-0000-0000-00000000000b'', ''monthly'', 1)');
  PERFORM pg_temp.expect_denied('entry in A personal space', 'INSERT INTO divitap.personal_entries (id, idempotency_key, space_id, owner_user_id, amount_minor, currency, category, merchant, month_key) VALUES (''b5000000-0000-0000-0000-000000000005'', ''attack-b-3'', ''a5000000-0000-0000-0000-000000000005'', ''b0000000-0000-0000-0000-00000000000b'', 1, ''EUR'', ''x'', ''x'', ''2026-12'')');
  PERFORM pg_temp.expect_denied('budget on A space', 'INSERT INTO divitap.budgets (id, space_id, owner_user_id, category, limit_minor, currency) VALUES (''b6000000-0000-0000-0000-000000000006'', ''a5000000-0000-0000-0000-000000000005'', ''b0000000-0000-0000-0000-00000000000b'', ''x'', 1, ''EUR'')');
  PERFORM pg_temp.expect_denied('share link for A group', 'INSERT INTO divitap.balance_share_links (id, share_token, owner_user_id, group_id, title, currency, summary_json) VALUES (''b7000000-0000-0000-0000-000000000007'', ''tok_attack_b'', ''b0000000-0000-0000-0000-00000000000b'', ''a2000000-0000-0000-0000-000000000002'', ''x'', ''EUR'', ''[]''::jsonb)');
  PERFORM pg_temp.expect_denied('merchant rule targeting A group', 'INSERT INTO divitap.merchant_rules (id, owner_user_id, normalized_merchant, category, default_decision, target_group_id) VALUES (''ba000000-0000-0000-0000-00000000000a'', ''b0000000-0000-0000-0000-00000000000b'', ''x'', ''x'', ''SHARED'', ''a2000000-0000-0000-0000-000000000002'')');
  PERFORM pg_temp.expect_denied('expense on A friend link', 'INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, friend_link_id, created_by, amount_minor, currency, description, payers_json, splits_json) VALUES (''bb000000-0000-0000-0000-00000000000b'', ''attack-b-4'', ''EXPENSE'', ''a1000000-0000-0000-0000-000000000001'', ''b0000000-0000-0000-0000-00000000000b'', 100, ''EUR'', ''x'', ''[{"participantId":"b0000000-0000-0000-0000-00000000000b","paidMinor":100}]'', ''[{"participantId":"b0000000-0000-0000-0000-00000000000b","shareMinor":100}]'')');
  PERFORM pg_temp.expect_denied('audit row as A', 'INSERT INTO divitap.audit_log (id, actor_user_id, action, entity_type, entity_id) VALUES (''b8000000-0000-0000-0000-000000000008'', ''a0000000-0000-0000-0000-00000000000a'', ''CREATE'', ''x'', ''b8000000-0000-0000-0000-000000000008'')');
  PERFORM pg_temp.expect_denied('profile as A', 'INSERT INTO divitap.profiles (id, display_name) VALUES (''a0000000-0000-0000-0000-00000000000a'', ''x'') ON CONFLICT (id) DO UPDATE SET display_name = ''x''');

  -- Changing or deleting A's rows
  PERFORM pg_temp.expect_denied('rename A profile', 'UPDATE divitap.profiles SET display_name = ''x'' WHERE id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('edit A friend', 'UPDATE divitap.friends SET display_name = ''x'' WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('rename A group', 'UPDATE divitap.groups SET name = ''x'' WHERE id = ''a2000000-0000-0000-0000-000000000002''');
  PERFORM pg_temp.expect_denied('edit A membership', 'UPDATE divitap.group_members SET user_id = ''b0000000-0000-0000-0000-00000000000b'' WHERE group_id = ''a2000000-0000-0000-0000-000000000002''');
  PERFORM pg_temp.expect_denied('edit A ledger', 'UPDATE divitap.ledger_entries SET amount_minor = 1 WHERE id = ''a4000000-0000-0000-0000-000000000004''');
  PERFORM pg_temp.expect_denied('delete A ledger', 'DELETE FROM divitap.ledger_entries WHERE id = ''a4000000-0000-0000-0000-000000000004''');
  PERFORM pg_temp.expect_denied('edit A personal entry', 'UPDATE divitap.personal_entries SET amount_minor = 1 WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('delete A personal space', 'DELETE FROM divitap.personal_spaces WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('edit A recurring', 'UPDATE divitap.recurring_expenses SET amount_minor = 1 WHERE created_by = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('delete A budget', 'DELETE FROM divitap.budgets WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('delete A merchant rule', 'DELETE FROM divitap.merchant_rules WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('revoke A share link', 'UPDATE divitap.balance_share_links SET revoked_at = NOW() WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('edit A preferences', 'UPDATE divitap.user_preferences SET digest_hour = 3 WHERE owner_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('delete A consent', 'DELETE FROM divitap.consent_records WHERE user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('delete A audit log', 'DELETE FROM divitap.audit_log WHERE actor_user_id = ''a0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('delete A account', 'SELECT divitap.delete_and_anonymize_account(''a0000000-0000-0000-0000-00000000000a'')');
END $$;

-- Signed out (role "anon") must see nothing at all.
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
DO $$
BEGIN
  PERFORM pg_temp.expect_denied('anon read ledger', 'SELECT 1 FROM divitap.ledger_entries');
  PERFORM pg_temp.expect_denied('anon read personal', 'SELECT 1 FROM divitap.personal_entries');
  PERFORM pg_temp.expect_denied('anon insert ledger', 'INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, created_by, amount_minor, currency, description, payers_json, splits_json) VALUES (''b9000000-0000-0000-0000-000000000009'', ''attack-anon'', ''EXPENSE'', ''a0000000-0000-0000-0000-00000000000a'', 1, ''EUR'', ''x'', ''[{"participantId":"b0000000-0000-0000-0000-00000000000b","paidMinor":1}]'', ''[{"participantId":"b0000000-0000-0000-0000-00000000000b","shareMinor":1}]'')');
  PERFORM pg_temp.expect_denied('anon delete account', 'SELECT divitap.delete_and_anonymize_account(''a0000000-0000-0000-0000-00000000000a'')');
END $$;

ROLLBACK;
