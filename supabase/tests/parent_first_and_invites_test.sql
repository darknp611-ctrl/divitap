-- Design 2 (docs/architecture/sync/02-parent-first-upload.md): parent-first upload, the payer/split check,
-- membership rules and invitations, run as signed-in Data API users. Rolled back at the end.

BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at, phone, phone_confirmed_at) VALUES
  ('a0000000-0000-0000-0000-0000000000a1', 'inv-a@example.com', NOW(), NULL, NULL),
  ('b0000000-0000-0000-0000-0000000000b1', 'inv-b@example.com', NOW(), '15145550101', NOW()),
  -- C has not confirmed the email and not verified the phone.
  ('c0000000-0000-0000-0000-0000000000c1', 'inv-c@example.com', NULL, '15145550102', NULL)
ON CONFLICT (id) DO NOTHING;
INSERT INTO divitap.profiles (id, display_name) VALUES
  ('a0000000-0000-0000-0000-0000000000a1', 'Ana'),
  ('b0000000-0000-0000-0000-0000000000b1', 'Ben'),
  ('c0000000-0000-0000-0000-0000000000c1', 'Cai')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name; -- sign-up trigger already made the profile

CREATE FUNCTION pg_temp.as_user(uid TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
END $$;

-- The statement must fail (any error), or touch no row.
CREATE FUNCTION pg_temp.expect_fail(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  n BIGINT;
BEGIN
  BEGIN
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    RETURN;
  END;
  IF n > 0 THEN
    RAISE EXCEPTION 'SHOULD HAVE FAILED: % (% rows)', label, n;
  END IF;
END $$;

CREATE FUNCTION pg_temp.expect_count(label TEXT, query TEXT, expected BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  n BIGINT;
BEGIN
  EXECUTE 'SELECT COUNT(*) FROM (' || query || ') q' INTO n;
  IF n <> expected THEN
    RAISE EXCEPTION 'WRONG COUNT: % (got %, expected %)', label, n, expected;
  END IF;
END $$;

SET LOCAL ROLE authenticated;

-- 1. A uploads in parent-first order: group, own owner row, a placeholder, then the expense.
SELECT pg_temp.as_user('a0000000-0000-0000-0000-0000000000a1');
DO $$
BEGIN
  PERFORM pg_temp.expect_fail('ledger row before its group',
    'INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, description, payers_json, splits_json)
     VALUES (''a4000000-0000-0000-0000-0000000000a4'', ''pf-early'', ''EXPENSE'', ''a2000000-0000-0000-0000-0000000000a2'', ''a0000000-0000-0000-0000-0000000000a1'', 100, ''EUR'', ''x'',
             ''[{"participantId":"a","paidMinor":100}]'', ''[{"participantId":"a","shareMinor":100}]'')');
END $$;
INSERT INTO divitap.groups (id, name, created_by) VALUES ('a2000000-0000-0000-0000-0000000000a2', 'Flat', 'a0000000-0000-0000-0000-0000000000a1');
INSERT INTO divitap.group_members (id, group_id, user_id, role, display_name)
  VALUES ('a3000000-0000-0000-0000-0000000000a3', 'a2000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-0000000000a1', 'owner', 'Ana');
INSERT INTO divitap.group_members (id, group_id, user_id, role, display_name, placeholder_name)
  VALUES ('a3000000-0000-0000-0000-0000000000b3', 'a2000000-0000-0000-0000-0000000000a2', NULL, 'member', 'Ben', 'Ben');
INSERT INTO divitap.group_members (id, group_id, user_id, role, display_name, placeholder_name)
  VALUES ('a3000000-0000-0000-0000-0000000000c3', 'a2000000-0000-0000-0000-0000000000a2', NULL, 'member', 'Cai', 'Cai');
INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, description, payers_json, splits_json)
  VALUES ('a4000000-0000-0000-0000-0000000000a5', 'pf-dinner', 'EXPENSE', 'a2000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-0000000000a1', 3001, 'EUR', 'Dinner',
          '[{"participantId":"a0000000-0000-0000-0000-0000000000a1","paidMinor":3001}]',
          '[{"participantId":"a0000000-0000-0000-0000-0000000000a1","shareMinor":1001},{"participantId":"a3000000-0000-0000-0000-0000000000b3","shareMinor":1000},{"participantId":"a3000000-0000-0000-0000-0000000000c3","shareMinor":1000}]');

-- 2. The payer/split check.
DO $$
DECLARE
  base TEXT := 'INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, description, payers_json, splits_json)
                VALUES (gen_random_uuid(), gen_random_uuid()::text, ''EXPENSE'', ''a2000000-0000-0000-0000-0000000000a2'', ''a0000000-0000-0000-0000-0000000000a1'', 100, ''EUR'', ''x'', ';
BEGIN
  PERFORM pg_temp.expect_fail('fractional payer', base || '''[{"participantId":"a","paidMinor":99.5},{"participantId":"b","paidMinor":0.5}]'', ''[{"participantId":"a","shareMinor":100}]'')');
  PERFORM pg_temp.expect_fail('negative split', base || '''[{"participantId":"a","paidMinor":100}]'', ''[{"participantId":"a","shareMinor":150},{"participantId":"b","shareMinor":-50}]'')');
  PERFORM pg_temp.expect_fail('payers do not add up', base || '''[{"participantId":"a","paidMinor":90}]'', ''[{"participantId":"a","shareMinor":100}]'')');
  PERFORM pg_temp.expect_fail('splits do not add up', base || '''[{"participantId":"a","paidMinor":100}]'', ''[{"participantId":"a","shareMinor":99}]'')');
  PERFORM pg_temp.expect_fail('amount as text', base || '''[{"participantId":"a","paidMinor":"100"}]'', ''[{"participantId":"a","shareMinor":100}]'')');
END $$;

-- 3. A invites: Ben by email, Cai by link (claiming the Cai placeholder), and Cai's unverified email and phone.
SELECT set_config('test.link_cai', divitap.create_group_invite('a2000000-0000-0000-0000-0000000000a2', 'link', NULL, 'a3000000-0000-0000-0000-0000000000c3'), true);
SELECT divitap.create_group_invite('a2000000-0000-0000-0000-0000000000a2', 'email', '  INV-B@Example.com ', 'a3000000-0000-0000-0000-0000000000b3');
SELECT divitap.create_group_invite('a2000000-0000-0000-0000-0000000000a2', 'email', 'inv-c@example.com');
SELECT divitap.create_group_invite('a2000000-0000-0000-0000-0000000000a2', 'phone', '+1 (514) 555-0102');
DO $$
BEGIN
  IF current_setting('test.link_cai') !~ '^[0-9A-HJKMNP-TV-Z]{16}$' THEN
    RAISE EXCEPTION 'link token has the wrong shape: %', current_setting('test.link_cai');
  END IF;
  PERFORM pg_temp.expect_count('inviter sees own invites', 'SELECT 1 FROM divitap.group_invites', 4);
  PERFORM pg_temp.expect_count('token is never stored', 'SELECT 1 FROM divitap.group_invites WHERE token_hash = ''' || current_setting('test.link_cai') || '''', 0);
  PERFORM pg_temp.expect_fail('invite claiming a member of another group',
    'SELECT divitap.create_group_invite(''a2000000-0000-0000-0000-0000000000a2'', ''link'', NULL, gen_random_uuid())');
  PERFORM pg_temp.expect_fail('invite claiming a real member',
    'SELECT divitap.create_group_invite(''a2000000-0000-0000-0000-0000000000a2'', ''link'', NULL, ''a3000000-0000-0000-0000-0000000000a3'')');
  PERFORM pg_temp.expect_fail('direct insert into invites',
    'INSERT INTO divitap.group_invites (group_id, invited_by, channel, target) VALUES (''a2000000-0000-0000-0000-0000000000a2'', ''a0000000-0000-0000-0000-0000000000a1'', ''email'', ''x@example.com'')');
END $$;

-- 4. B (not a member yet) cannot join or claim anything directly, and sees no invite rows.
SELECT pg_temp.as_user('b0000000-0000-0000-0000-0000000000b1');
DO $$
BEGIN
  PERFORM pg_temp.expect_count('B cannot read invites', 'SELECT 1 FROM divitap.group_invites', 0);
  PERFORM pg_temp.expect_fail('B adds self to A group',
    'INSERT INTO divitap.group_members (id, group_id, user_id) VALUES (gen_random_uuid(), ''a2000000-0000-0000-0000-0000000000a2'', ''b0000000-0000-0000-0000-0000000000b1'')');
  PERFORM pg_temp.expect_fail('B claims a placeholder directly',
    'UPDATE divitap.group_members SET user_id = ''b0000000-0000-0000-0000-0000000000b1'' WHERE id = ''a3000000-0000-0000-0000-0000000000b3''');
  PERFORM pg_temp.expect_fail('B creates an invite to A group',
    'SELECT divitap.create_group_invite(''a2000000-0000-0000-0000-0000000000a2'', ''link'')');
END $$;
-- B's own group: B cannot put A into it with A's user id, as owner or member.
INSERT INTO divitap.groups (id, name, created_by) VALUES ('b2000000-0000-0000-0000-0000000000b2', 'Ben trip', 'b0000000-0000-0000-0000-0000000000b1');
INSERT INTO divitap.group_members (id, group_id, user_id, role) VALUES ('b3000000-0000-0000-0000-0000000000b3', 'b2000000-0000-0000-0000-0000000000b2', 'b0000000-0000-0000-0000-0000000000b1', 'owner');
DO $$
BEGIN
  PERFORM pg_temp.expect_fail('B adds A as member',
    'INSERT INTO divitap.group_members (id, group_id, user_id) VALUES (gen_random_uuid(), ''b2000000-0000-0000-0000-0000000000b2'', ''a0000000-0000-0000-0000-0000000000a1'')');
  PERFORM pg_temp.expect_fail('B adds A as owner',
    'INSERT INTO divitap.group_members (id, group_id, user_id, role) VALUES (gen_random_uuid(), ''b2000000-0000-0000-0000-0000000000b2'', ''a0000000-0000-0000-0000-0000000000a1'', ''owner'')');
  PERFORM pg_temp.expect_fail('B points a placeholder at A',
    'WITH p AS (INSERT INTO divitap.group_members (id, group_id, user_id) VALUES (''b3000000-0000-0000-0000-0000000000b4'', ''b2000000-0000-0000-0000-0000000000b2'', NULL) RETURNING id)
     UPDATE divitap.group_members SET user_id = ''a0000000-0000-0000-0000-0000000000a1'' WHERE id = ''b3000000-0000-0000-0000-0000000000b4''');

  -- B sees exactly the email invite addressed to B's confirmed email; C's unconfirmed ones match nobody.
  PERFORM pg_temp.expect_count('B sees own invitation', 'SELECT 1 FROM divitap.my_invitations()', 1);
  PERFORM pg_temp.expect_count('B sees group and inviter only',
    'SELECT 1 FROM divitap.my_invitations() WHERE group_name = ''Flat'' AND inviter_name = ''Ana''', 1);
  -- Design 3: nothing of the group downloads before B joins.
  PERFORM pg_temp.expect_count('B cannot read the group before joining', 'SELECT 1 FROM divitap.groups WHERE id = ''a2000000-0000-0000-0000-0000000000a2''', 0);
  PERFORM pg_temp.expect_count('B cannot read the expense before joining',
    'SELECT 1 FROM divitap.ledger_entries WHERE id = ''a4000000-0000-0000-0000-0000000000a5''', 0);
END $$;

-- 5. C (unconfirmed email, unverified phone) sees nothing and cannot accept B's invite.
SELECT pg_temp.as_user('c0000000-0000-0000-0000-0000000000c1');
DO $$
DECLARE
  b_invite UUID;
BEGIN
  PERFORM pg_temp.expect_count('unconfirmed email and phone match nothing', 'SELECT 1 FROM divitap.my_invitations()', 0);
  RESET ROLE;
  SELECT id INTO b_invite FROM divitap.group_invites WHERE target = 'inv-b@example.com';
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.expect_fail('C accepts invite addressed to B',
    format('SELECT divitap.accept_group_invite_by_id(%L)', b_invite));
  PERFORM divitap.decline_group_invite_by_id(b_invite); -- not C's invite: quietly does nothing
  RESET ROLE;
  PERFORM pg_temp.expect_count('B''s invite survives C''s attempts',
    format('SELECT 1 FROM divitap.group_invites WHERE id = %L', b_invite), 1);
  SET LOCAL ROLE authenticated;
END $$;

-- 6. B accepts by id: claims the Ben placeholder, and the invite is gone.
SELECT pg_temp.as_user('b0000000-0000-0000-0000-0000000000b1');
SELECT divitap.accept_group_invite_by_id((SELECT invite_id FROM divitap.my_invitations() LIMIT 1));
DO $$
BEGIN
  PERFORM pg_temp.expect_count('B claimed the Ben placeholder',
    'SELECT 1 FROM divitap.group_members WHERE id = ''a3000000-0000-0000-0000-0000000000b3'' AND user_id = ''b0000000-0000-0000-0000-0000000000b1''', 1);
  PERFORM pg_temp.expect_count('B now sees the group expense',
    'SELECT 1 FROM divitap.ledger_entries WHERE id = ''a4000000-0000-0000-0000-0000000000a5''', 1);
  PERFORM pg_temp.expect_count('accepted invite is gone', 'SELECT 1 FROM divitap.my_invitations()', 0);
  -- Design 3: B downloads the group and its members; the claimed row has a higher version, so phones
  -- that already had the placeholder take the change.
  PERFORM pg_temp.expect_count('B now sees the group', 'SELECT 1 FROM divitap.groups WHERE id = ''a2000000-0000-0000-0000-0000000000a2''', 1);
  PERFORM pg_temp.expect_count('B sees every member row',
    'SELECT 1 FROM divitap.group_members WHERE group_id = ''a2000000-0000-0000-0000-0000000000a2''', 3);
  PERFORM pg_temp.expect_count('claimed row version went up',
    'SELECT 1 FROM divitap.group_members WHERE id = ''a3000000-0000-0000-0000-0000000000b3'' AND version > 1', 1);
  -- A member who is not the inviter still cannot read the group's invites.
  PERFORM pg_temp.expect_count('member cannot read group invites', 'SELECT 1 FROM divitap.group_invites', 0);
  -- A member cannot edit another member's row or change roles.
  PERFORM pg_temp.expect_fail('B renames A member row',
    'UPDATE divitap.group_members SET display_name = ''x'' WHERE id = ''a3000000-0000-0000-0000-0000000000a3''');
  PERFORM pg_temp.expect_fail('B makes self owner',
    'UPDATE divitap.group_members SET role = ''owner'' WHERE id = ''a3000000-0000-0000-0000-0000000000b3''');
  PERFORM pg_temp.expect_fail('B moves own row to another group',
    'UPDATE divitap.group_members SET group_id = ''b2000000-0000-0000-0000-0000000000b2'' WHERE id = ''a3000000-0000-0000-0000-0000000000b3''');
  -- A guessed link does not open anything.
  PERFORM pg_temp.expect_count('guessed link previews nothing', 'SELECT 1 FROM divitap.preview_invite_link(''0000-0000-0000-0000'')', 0);
  PERFORM pg_temp.expect_fail('guessed link accepts nothing', 'SELECT divitap.accept_group_invite(''0000000000000000'')');
END $$;

-- 7. Joining twice fails: a second link to B.
SELECT pg_temp.as_user('a0000000-0000-0000-0000-0000000000a1');
SELECT set_config('test.link_again', divitap.create_group_invite('a2000000-0000-0000-0000-0000000000a2', 'link'), true);
SELECT pg_temp.as_user('b0000000-0000-0000-0000-0000000000b1');
DO $$
BEGIN
  PERFORM pg_temp.expect_fail('B joins twice', format('SELECT divitap.accept_group_invite(%L)', current_setting('test.link_again')));
END $$;

-- 8. C accepts the link, typed as a code (lower case, with dashes): claims the Cai placeholder.
SELECT pg_temp.as_user('c0000000-0000-0000-0000-0000000000c1');
DO $$
DECLARE
  tok TEXT := current_setting('test.link_cai');
  typed TEXT := lower(substr(tok, 1, 4) || '-' || substr(tok, 5, 4) || '-' || substr(tok, 9, 4) || '-' || substr(tok, 13, 4));
BEGIN
  PERFORM pg_temp.expect_count('C previews the link', format('SELECT 1 FROM divitap.preview_invite_link(%L) WHERE group_name = ''Flat''', typed), 1);
  PERFORM divitap.accept_group_invite(typed);
  PERFORM pg_temp.expect_count('C claimed the Cai placeholder',
    'SELECT 1 FROM divitap.group_members WHERE id = ''a3000000-0000-0000-0000-0000000000c3'' AND user_id = ''c0000000-0000-0000-0000-0000000000c1''', 1);
  PERFORM pg_temp.expect_fail('used link fails', format('SELECT divitap.accept_group_invite(%L)', tok));
END $$;

-- 9. An expired link fails.
RESET ROLE;
INSERT INTO divitap.group_invites (group_id, invited_by, channel, token_hash, expires_at)
  VALUES ('a2000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-0000000000a1', 'link',
          divitap.invite_token_hash('EXPIREDEXPIRED00'), NOW() - INTERVAL '1 minute');
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ('d0000000-0000-0000-0000-0000000000d1', 'inv-d@example.com', NOW())
  ON CONFLICT (id) DO NOTHING;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('d0000000-0000-0000-0000-0000000000d1');
DO $$
BEGIN
  PERFORM pg_temp.expect_fail('expired link fails', 'SELECT divitap.accept_group_invite(''EXPIREDEXPIRED00'')');
END $$;

-- 10. The 21st invitation in a day is refused, even after deleting the earlier ones.
--     A has sent 5 so far (link, 2 emails, phone, second link).
SELECT pg_temp.as_user('a0000000-0000-0000-0000-0000000000a1');
DELETE FROM divitap.group_invites;
DO $$
BEGIN
  FOR i IN 6 .. 20 LOOP
    PERFORM divitap.create_group_invite('a2000000-0000-0000-0000-0000000000a2', 'link');
  END LOOP;
  PERFORM pg_temp.expect_fail('21st invite in a day', 'SELECT divitap.create_group_invite(''a2000000-0000-0000-0000-0000000000a2'', ''link'')');
END $$;

-- B has sent nothing today: three invites to one address work, the fourth is refused.
SELECT pg_temp.as_user('b0000000-0000-0000-0000-0000000000b1');
DO $$
BEGIN
  FOR i IN 1 .. 3 LOOP
    PERFORM divitap.create_group_invite('b2000000-0000-0000-0000-0000000000b2', 'email', 'someone@example.com');
  END LOOP;
  PERFORM pg_temp.expect_fail('4th invite to one address',
    'SELECT divitap.create_group_invite(''b2000000-0000-0000-0000-0000000000b2'', ''email'', ''someone@example.com'')');
  PERFORM pg_temp.expect_count('a repeat refreshes the one open invite', 'SELECT 1 FROM divitap.group_invites WHERE target = ''someone@example.com''', 1);
END $$;
SELECT pg_temp.as_user('a0000000-0000-0000-0000-0000000000a1');

-- 11. Account deletion removes invitations sent by the user and clears the phone.
SELECT divitap.delete_and_anonymize_account('a0000000-0000-0000-0000-0000000000a1');
RESET ROLE;
DO $$
BEGIN
  PERFORM pg_temp.expect_count('deleted user has no invites left',
    'SELECT 1 FROM divitap.group_invites WHERE invited_by = ''a0000000-0000-0000-0000-0000000000a1''', 0);
  PERFORM pg_temp.expect_count('deleted user member name anonymized',
    'SELECT 1 FROM divitap.group_members WHERE user_id = ''a0000000-0000-0000-0000-0000000000a1'' AND display_name = ''Deleted user''', 1);
END $$;

ROLLBACK;
