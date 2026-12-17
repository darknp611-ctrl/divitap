-- Hardening test (migration 20261217000012). Every statement runs as a signed-in user through the Data
-- API role ("authenticated"). Rolled back at the end.
--   A = c1...0a, B = c1...0b, C = c1...0c.

BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('c1000000-0000-0000-0000-00000000000a', 'hard-a@example.com', NOW()),
  ('c1000000-0000-0000-0000-00000000000b', 'hard-b@example.com', NOW()),
  ('c1000000-0000-0000-0000-00000000000c', 'hard-c@example.com', NOW())
ON CONFLICT (id) DO NOTHING;

-- Seed as superuser. G1: integrity tests. G2: another group A belongs to. G3: equal-rights tests.
INSERT INTO divitap.groups (id, name, created_by) VALUES
  ('c2000000-0000-0000-0000-000000000001', 'Flat', 'c1000000-0000-0000-0000-00000000000a'),
  ('c2000000-0000-0000-0000-000000000002', 'Trip', 'c1000000-0000-0000-0000-00000000000a'),
  ('c2000000-0000-0000-0000-000000000003', 'House', 'c1000000-0000-0000-0000-00000000000a');
INSERT INTO divitap.group_members (id, group_id, user_id, role, display_name) VALUES
  ('c3000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-00000000000a', 'owner', 'Ann'),
  ('c3000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-00000000000b', 'member', 'Bo'),
  ('c3000000-0000-0000-0000-000000000003', 'c2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-00000000000a', 'owner', 'Ann'),
  ('c3000000-0000-0000-0000-000000000004', 'c2000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000a', 'owner', 'Ann'),
  ('c3000000-0000-0000-0000-000000000005', 'c2000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000b', 'member', 'Bo');
INSERT INTO divitap.group_members (id, group_id, placeholder_name, display_name) VALUES
  ('c3000000-0000-0000-0000-000000000006', 'c2000000-0000-0000-0000-000000000003', 'Pat', 'Pat');
-- E1 (in G1) and E3 (in G3): Bo paid 1000, split Ann 500 / Bo 500. E2 (in G2): Ann alone.
INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, description, payers_json, splits_json) VALUES
  ('c4000000-0000-0000-0000-000000000001', 'h-e1', 'EXPENSE', 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-00000000000b', 1000, 'EUR', 'Rent',
   '[{"participantId":"c1000000-0000-0000-0000-00000000000b","paidMinor":1000}]',
   '[{"participantId":"c1000000-0000-0000-0000-00000000000a","shareMinor":500},{"participantId":"c1000000-0000-0000-0000-00000000000b","shareMinor":500}]'),
  ('c4000000-0000-0000-0000-000000000002', 'h-e2', 'EXPENSE', 'c2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-00000000000a', 700, 'EUR', 'Hotel',
   '[{"participantId":"c1000000-0000-0000-0000-00000000000a","paidMinor":700}]',
   '[{"participantId":"c1000000-0000-0000-0000-00000000000a","shareMinor":700}]'),
  ('c4000000-0000-0000-0000-000000000003', 'h-e3', 'EXPENSE', 'c2000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000b', 1000, 'EUR', 'Food',
   '[{"participantId":"c1000000-0000-0000-0000-00000000000b","paidMinor":1000}]',
   '[{"participantId":"c1000000-0000-0000-0000-00000000000a","shareMinor":500},{"participantId":"c1000000-0000-0000-0000-00000000000b","shareMinor":500}]');

-- Helpers ---------------------------------------------------------------------------------------------
CREATE FUNCTION pg_temp.as_user(u UUID) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub', u::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
END $$;

-- The statement must be refused: an error of the expected families, or no row touched.
CREATE FUNCTION pg_temp.expect_denied(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  n BIGINT;
BEGIN
  BEGIN
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR raise_exception OR check_violation OR foreign_key_violation OR unique_violation OR no_data_found THEN
    RETURN;
  END;
  IF n > 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: % (% rows)', label, n;
  END IF;
END $$;

-- The statement must raise an error (zero rows is NOT enough, so a typo in an id cannot pass).
CREATE FUNCTION pg_temp.expect_error(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    RETURN;
  END;
  RAISE EXCEPTION 'ATTACK SUCCEEDED (no error raised): %', label;
END $$;

-- The statement must work and touch at least one row.
CREATE FUNCTION pg_temp.expect_rows(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  n BIGINT;
BEGIN
  EXECUTE stmt;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n < 1 THEN
    RAISE EXCEPTION 'EXPECTED A ROW: %', label;
  END IF;
END $$;

-- A ledger insert with sensible defaults: the author pays everything and owes everything.
CREATE FUNCTION pg_temp.ins(
  p_id UUID, p_key TEXT, p_by UUID, p_grp UUID, p_kind TEXT DEFAULT 'EXPENSE', p_target UUID DEFAULT NULL,
  p_amount BIGINT DEFAULT 100, p_payers TEXT DEFAULT NULL, p_splits TEXT DEFAULT NULL,
  p_cp UUID DEFAULT NULL, p_friend UUID DEFAULT NULL
) RETURNS TEXT LANGUAGE sql AS $$
  SELECT format(
    'INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, target_entry_id, group_id, friend_link_id, counterparty_user_id, created_by, amount_minor, currency, description, payers_json, splits_json) VALUES (%L, %L, %L, %L, %L, %L, %L, %L, %s, ''EUR'', ''t'', %L::jsonb, %L::jsonb)',
    p_id, p_key, p_kind, p_target, p_grp, p_friend, p_cp, p_by, p_amount,
    COALESCE(p_payers, format('[{"participantId":"%s","paidMinor":%s}]', p_by, p_amount)),
    COALESCE(p_splits, format('[{"participantId":"%s","shareMinor":%s}]', p_by, p_amount)));
$$;

-- 1. received_at is the server's clock -----------------------------------------------------------------
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000a');
DO $$
BEGIN
  INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, description, payers_json, splits_json, created_at, received_at)
  VALUES ('c5000000-0000-0000-0000-000000000001', 'h-time', 'EXPENSE', 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-00000000000a', 100, 'EUR', 'late upload',
          '[{"participantId":"c1000000-0000-0000-0000-00000000000a","paidMinor":100}]',
          '[{"participantId":"c1000000-0000-0000-0000-00000000000a","shareMinor":100}]', '2000-01-01', '2000-01-01');
  IF (SELECT received_at FROM divitap.ledger_entries WHERE id = 'c5000000-0000-0000-0000-000000000001') < NOW() - INTERVAL '1 minute' THEN
    RAISE EXCEPTION 'received_at was taken from the client';
  END IF;
END $$;

-- 2. An idempotency key belongs to its author -----------------------------------------------------------
DO $$
BEGIN
  PERFORM pg_temp.expect_rows('A uses key k-dup', pg_temp.ins('c5000000-0000-0000-0000-000000000002', 'k-dup', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001'));
END $$;
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000b');
DO $$
BEGIN
  PERFORM pg_temp.expect_rows('B uses the same key', pg_temp.ins('c5000000-0000-0000-0000-000000000003', 'k-dup', 'c1000000-0000-0000-0000-00000000000b', 'c2000000-0000-0000-0000-000000000001'));
  PERFORM pg_temp.expect_denied('B repeats own key', pg_temp.ins('c5000000-0000-0000-0000-000000000004', 'k-dup', 'c1000000-0000-0000-0000-00000000000b', 'c2000000-0000-0000-0000-000000000001'));
END $$;

-- 3. No forged friends or counterparties -----------------------------------------------------------------
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000a');
DO $$
BEGIN
  PERFORM pg_temp.expect_denied('friend row naming B', 'INSERT INTO divitap.friends (id, owner_user_id, friend_user_id, display_name) VALUES (''c6000000-0000-0000-0000-000000000001'', ''c1000000-0000-0000-0000-00000000000a'', ''c1000000-0000-0000-0000-00000000000b'', ''Bo'')');
  PERFORM pg_temp.expect_rows('plain friend row', 'INSERT INTO divitap.friends (id, owner_user_id, display_name) VALUES (''c6000000-0000-0000-0000-000000000002'', ''c1000000-0000-0000-0000-00000000000a'', ''Carol'')');
  PERFORM pg_temp.expect_denied('link a friend to B afterwards', 'UPDATE divitap.friends SET friend_user_id = ''c1000000-0000-0000-0000-00000000000b'' WHERE id = ''c6000000-0000-0000-0000-000000000002''');
  PERFORM pg_temp.expect_denied('counterparty B without a link', pg_temp.ins('c5000000-0000-0000-0000-000000000005', 'h-cp1', 'c1000000-0000-0000-0000-00000000000a', NULL, p_cp => 'c1000000-0000-0000-0000-00000000000b'));
  PERFORM pg_temp.expect_denied('counterparty B on an unlinked friend', pg_temp.ins('c5000000-0000-0000-0000-000000000006', 'h-cp2', 'c1000000-0000-0000-0000-00000000000a', NULL, p_cp => 'c1000000-0000-0000-0000-00000000000b', p_friend => 'c6000000-0000-0000-0000-000000000002'));
  PERFORM pg_temp.expect_denied('counterparty B on a group entry', pg_temp.ins('c5000000-0000-0000-0000-000000000007', 'h-cp3', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', p_cp => 'c1000000-0000-0000-0000-00000000000b'));
END $$;

-- 4. Ledger integrity -----------------------------------------------------------------------------------------
DO $$
BEGIN
  PERFORM pg_temp.expect_denied('EDIT whose splits do not add up', pg_temp.ins('c5000000-0000-0000-0000-000000000010', 'h-i1', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'EDIT', 'c4000000-0000-0000-0000-000000000001', 1000,
    p_payers => '[{"participantId":"c1000000-0000-0000-0000-00000000000b","paidMinor":1000}]',
    p_splits => '[{"participantId":"c1000000-0000-0000-0000-00000000000a","shareMinor":1}]'));
  PERFORM pg_temp.expect_denied('payer without paidMinor', pg_temp.ins('c5000000-0000-0000-0000-000000000011', 'h-i2', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', p_payers => '[{"participantId":"x"}]'));
  PERFORM pg_temp.expect_denied('split without shareMinor', pg_temp.ins('c5000000-0000-0000-0000-000000000012', 'h-i3', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', p_splits => '[{"participantId":"x"}]'));
  PERFORM pg_temp.expect_denied('EDIT without a target', pg_temp.ins('c5000000-0000-0000-0000-000000000013', 'h-i4', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'EDIT'));
  PERFORM pg_temp.expect_denied('DELETE aimed at another group', pg_temp.ins('c5000000-0000-0000-0000-000000000014', 'h-i5', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'DELETE', 'c4000000-0000-0000-0000-000000000002', 0, '[]', '[]'));
  PERFORM pg_temp.expect_denied('DELETE of a group expense with no group', pg_temp.ins('c5000000-0000-0000-0000-000000000015', 'h-i6', 'c1000000-0000-0000-0000-00000000000a', NULL, 'DELETE', 'c4000000-0000-0000-0000-000000000001', 0, '[]', '[]'));
  PERFORM pg_temp.expect_denied('DELETE of a missing entry', pg_temp.ins('c5000000-0000-0000-0000-000000000016', 'h-i7', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'DELETE', 'c4000000-0000-0000-0000-0000000000ff', 0, '[]', '[]'));
  PERFORM pg_temp.expect_denied('amount above the cap', pg_temp.ins('c5000000-0000-0000-0000-000000000017', 'h-i8', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', p_amount => 99999999999999));
  PERFORM pg_temp.expect_rows('a correct EDIT by another member', pg_temp.ins('c5000000-0000-0000-0000-000000000018', 'h-i9', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', 'EDIT', 'c4000000-0000-0000-0000-000000000001', 1000,
    p_payers => '[{"participantId":"c1000000-0000-0000-0000-00000000000b","paidMinor":1000}]',
    p_splits => '[{"participantId":"c1000000-0000-0000-0000-00000000000a","shareMinor":600},{"participantId":"c1000000-0000-0000-0000-00000000000b","shareMinor":400}]'));
END $$;

-- 5. Equal rights ------------------------------------------------------------------------------------------------
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000b');
DO $$
BEGIN
  -- Bo did not create the group and still has every right a member has.
  PERFORM pg_temp.expect_rows('member renames the group and sets a logo', 'UPDATE divitap.groups SET name = ''Our house'', logo = ''home'' WHERE id = ''c2000000-0000-0000-0000-000000000003''');
  PERFORM pg_temp.expect_denied('member takes over created_by', 'UPDATE divitap.groups SET created_by = ''c1000000-0000-0000-0000-00000000000b'' WHERE id = ''c2000000-0000-0000-0000-000000000003''');
  PERFORM pg_temp.expect_denied('group name with a link', 'UPDATE divitap.groups SET name = ''claim at http://evil.example'' WHERE id = ''c2000000-0000-0000-0000-000000000003''');
  PERFORM pg_temp.expect_rows('member renames a placeholder', 'UPDATE divitap.group_members SET display_name = ''Patricia'' WHERE id = ''c3000000-0000-0000-0000-000000000006''');
  PERFORM pg_temp.expect_rows('member adds a placeholder', 'INSERT INTO divitap.group_members (id, group_id, placeholder_name, display_name) VALUES (''c3000000-0000-0000-0000-000000000007'', ''c2000000-0000-0000-0000-000000000003'', ''Sam'', ''Sam'')');
  PERFORM pg_temp.expect_denied('member renames another real member', 'UPDATE divitap.group_members SET display_name = ''Boss'' WHERE id = ''c3000000-0000-0000-0000-000000000004''');
  PERFORM pg_temp.expect_denied('member makes themselves owner', 'UPDATE divitap.group_members SET role = ''owner'' WHERE id = ''c3000000-0000-0000-0000-000000000005''');
  -- Bo is owed 500, so nobody can remove Bo, and Bo cannot leave.
  PERFORM pg_temp.expect_denied('leave with money owed', 'UPDATE divitap.group_members SET left_at = NOW() WHERE id = ''c3000000-0000-0000-0000-000000000005''');
END $$;
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000a');
DO $$
BEGIN
  PERFORM pg_temp.expect_denied('remove a member who is owed money', 'UPDATE divitap.group_members SET left_at = NOW() WHERE id = ''c3000000-0000-0000-0000-000000000005''');
  PERFORM pg_temp.expect_denied('remove a member who owes money (self)', 'UPDATE divitap.group_members SET left_at = NOW() WHERE id = ''c3000000-0000-0000-0000-000000000004''');
  -- Ann pays Bo 500: everything is settled.
  PERFORM pg_temp.expect_rows('settle up', pg_temp.ins('c5000000-0000-0000-0000-000000000020', 'h-s1', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000003', 'SETTLEMENT', NULL, 500,
    '[{"participantId":"c1000000-0000-0000-0000-00000000000a","paidMinor":500}]',
    '[{"participantId":"c1000000-0000-0000-0000-00000000000b","shareMinor":500}]'));
  PERFORM pg_temp.expect_rows('remove a settled member', 'UPDATE divitap.group_members SET left_at = NOW() WHERE id = ''c3000000-0000-0000-0000-000000000005''');
  -- Ann is active, so she sees Bo's row: the guard itself must refuse to reopen it.
  PERFORM pg_temp.expect_error('reopen a removed member directly', 'UPDATE divitap.group_members SET left_at = NULL WHERE id = ''c3000000-0000-0000-0000-000000000005''');
  PERFORM pg_temp.expect_error('expense naming the removed member', pg_temp.ins('c5000000-0000-0000-0000-000000000022', 'h-x2', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000003', 'EXPENSE', NULL, 100,
    '[{"participantId":"c1000000-0000-0000-0000-00000000000a","paidMinor":100}]',
    '[{"participantId":"c1000000-0000-0000-0000-00000000000b","shareMinor":100}]'));
  PERFORM pg_temp.expect_error('expense naming a stranger', pg_temp.ins('c5000000-0000-0000-0000-000000000023', 'h-x3', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000003', 'EXPENSE', NULL, 100,
    '[{"participantId":"c1000000-0000-0000-0000-00000000000a","paidMinor":100}]',
    '[{"participantId":"c1000000-0000-0000-0000-00000000000c","shareMinor":100}]'));
  PERFORM pg_temp.expect_rows('expense with an uppercase id of an active member', pg_temp.ins('c5000000-0000-0000-0000-000000000024', 'h-x4', 'c1000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000003', 'EXPENSE', NULL, 100,
    '[{"participantId":"C1000000-0000-0000-0000-00000000000A","paidMinor":100}]',
    '[{"participantId":"c3000000-0000-0000-0000-000000000006","shareMinor":100}]'));
  -- The balance rule also covers placeholders: the expense above made Pat owe 100, so removing Pat is refused.
  PERFORM pg_temp.expect_denied('remove a placeholder who owes money', 'UPDATE divitap.group_members SET left_at = NOW() WHERE id = ''c3000000-0000-0000-0000-000000000006''');
  PERFORM pg_temp.expect_rows('remove a placeholder with no balance (Sam)', 'UPDATE divitap.group_members SET left_at = NOW() WHERE id = ''c3000000-0000-0000-0000-000000000007''');
END $$;

-- Bo is out: no rejoining alone, no reading the group, no adding self.
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000b');
DO $$
BEGIN
  PERFORM pg_temp.expect_denied('rejoin alone', 'UPDATE divitap.group_members SET left_at = NULL WHERE id = ''c3000000-0000-0000-0000-000000000005''');
  IF divitap.member_is_settled('c3000000-0000-0000-0000-000000000004') THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: a non-member can read balances through member_is_settled';
  END IF;
  PERFORM pg_temp.expect_error('add self again', 'INSERT INTO divitap.group_members (id, group_id, user_id) VALUES (''c3000000-0000-0000-0000-000000000008'', ''c2000000-0000-0000-0000-000000000003'', ''c1000000-0000-0000-0000-00000000000b'')');
  IF EXISTS (SELECT 1 FROM divitap.groups WHERE id = 'c2000000-0000-0000-0000-000000000003') THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: a removed member still reads the group';
  END IF;
  PERFORM pg_temp.expect_denied('new expense in the group they left', pg_temp.ins('c5000000-0000-0000-0000-000000000021', 'h-x1', 'c1000000-0000-0000-0000-00000000000b', 'c2000000-0000-0000-0000-000000000003'));
  IF divitap.is_group_member('c2000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000a') THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: is_group_member answers about another person';
  END IF;
END $$;

-- ...and comes back through an invitation, into the same member row.
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000a');
SELECT set_config('h.token', divitap.create_group_invite('c2000000-0000-0000-0000-000000000003', 'link'), true);
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000b');
SELECT divitap.accept_group_invite(current_setting('h.token'));
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM divitap.group_members
    WHERE id = 'c3000000-0000-0000-0000-000000000005' AND left_at IS NULL AND user_id = 'c1000000-0000-0000-0000-00000000000b'
  ) THEN
    RAISE EXCEPTION 'the invited member did not return to their old member row';
  END IF;
  IF (SELECT COUNT(*) FROM divitap.group_members WHERE group_id = 'c2000000-0000-0000-0000-000000000003' AND user_id = 'c1000000-0000-0000-0000-00000000000b') <> 1 THEN
    RAISE EXCEPTION 'rejoining created a second member row';
  END IF;
END $$;

-- 6. Invitations from strangers ------------------------------------------------------------------------------------
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000a');
SELECT divitap.create_group_invite('c2000000-0000-0000-0000-000000000003', 'email', 'hard-c@example.com');
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000c');
DO $$
DECLARE
  inv UUID;
BEGIN
  SELECT invite_id INTO inv FROM divitap.my_invitations();
  IF inv IS NULL THEN
    RAISE EXCEPTION 'the invited person cannot see the invitation';
  END IF;
  PERFORM divitap.block_inviter(inv);
  IF EXISTS (SELECT 1 FROM divitap.my_invitations()) THEN
    RAISE EXCEPTION 'a blocked inviter still reaches me';
  END IF;
END $$;
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000a');
SELECT set_config('h.token2', divitap.create_group_invite('c2000000-0000-0000-0000-000000000003', 'link'), true);
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000c');
DO $$
BEGIN
  PERFORM pg_temp.expect_error('accept a link from a blocked sender', format('SELECT divitap.accept_group_invite(%L)', current_setting('h.token2')));
END $$;
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000a');
DO $$
BEGIN
  PERFORM pg_temp.expect_denied('a new group named after a link', 'INSERT INTO divitap.groups (id, name, created_by) VALUES (''c2000000-0000-0000-0000-000000000009'', ''www.evil.example refund'', ''c1000000-0000-0000-0000-00000000000a'')');
  PERFORM pg_temp.expect_denied('schema_health write', 'UPDATE divitap.schema_health SET phase = ''x''');
END $$;

-- 7. A group has a size limit (it has 4 active members here) ----------------------------------------------------------
DO $$
DECLARE
  i INT;
BEGIN
  i := 0;
  WHILE (SELECT COUNT(*) FROM divitap.group_members WHERE group_id = 'c2000000-0000-0000-0000-000000000003' AND left_at IS NULL) < 50 LOOP
    i := i + 1;
    INSERT INTO divitap.group_members (id, group_id, placeholder_name, display_name)
    VALUES (gen_random_uuid(), 'c2000000-0000-0000-0000-000000000003', 'P' || i, 'P' || i);
  END LOOP;
  PERFORM pg_temp.expect_error('51st member', 'INSERT INTO divitap.group_members (id, group_id, placeholder_name, display_name) VALUES (gen_random_uuid(), ''c2000000-0000-0000-0000-000000000003'', ''Late'', ''Late'')');
END $$;

-- 7b. Deleting an account leaves its groups and frees the seat
SELECT pg_temp.as_user('c1000000-0000-0000-0000-00000000000b');
SELECT divitap.delete_and_anonymize_account('c1000000-0000-0000-0000-00000000000b');
RESET ROLE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM divitap.group_members
                 WHERE id = 'c3000000-0000-0000-0000-000000000005' AND left_at IS NOT NULL AND display_name = 'Deleted user') THEN
    RAISE EXCEPTION 'a deleted account still holds an active seat or its real name';
  END IF;
END $$;

-- 7c. The anonymous role reaches none of the helpers
RESET ROLE;
SET LOCAL ROLE anon;
DO $$
BEGIN
  PERFORM pg_temp.expect_error('anon asks is_group_member', 'SELECT divitap.is_group_member(''c2000000-0000-0000-0000-000000000003'', ''c1000000-0000-0000-0000-00000000000a'')');
  PERFORM pg_temp.expect_error('anon asks member_is_settled', 'SELECT divitap.member_is_settled(''c3000000-0000-0000-0000-000000000004'')');
  PERFORM pg_temp.expect_error('anon blocks an inviter', 'SELECT divitap.block_inviter(gen_random_uuid())');
END $$;
RESET ROLE;

-- 8. The append-only tables cannot be emptied -----------------------------------------------------------------------------
RESET ROLE;
DO $$
BEGIN
  PERFORM pg_temp.expect_denied('truncate the ledger', 'TRUNCATE divitap.ledger_entries');
  PERFORM pg_temp.expect_denied('truncate the audit log', 'TRUNCATE divitap.audit_log');
END $$;

ROLLBACK;
