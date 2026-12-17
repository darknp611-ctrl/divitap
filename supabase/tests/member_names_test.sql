-- A person who joins through an invitation appears under their sign-up name, not "Unknown member".
BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('e0000000-0000-0000-0000-0000000000e1', 'owner-e@example.com', NOW(), '{"full_name": "Erin Owner"}'),
  ('f0000000-0000-0000-0000-0000000000f1', 'agni.test@example.com', NOW(), '{"full_name": "Agni Patel"}'),
  ('f0000000-0000-0000-0000-0000000000f2', 'noname.test@example.com', NOW(), '{}');

CREATE FUNCTION pg_temp.as_user(uid TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
END $$;

DO $$
BEGIN
  IF (SELECT display_name FROM divitap.profiles WHERE id = 'f0000000-0000-0000-0000-0000000000f1') IS DISTINCT FROM 'Agni Patel' THEN
    RAISE EXCEPTION 'FAIL: sign-up did not create a named profile';
  END IF;
  IF (SELECT display_name FROM divitap.profiles WHERE id = 'f0000000-0000-0000-0000-0000000000f2') IS DISTINCT FROM 'Member' THEN
    RAISE EXCEPTION 'FAIL: profile without a sign-up name should fall back to Member (never the email, migration 12)';
  END IF;
END $$;

INSERT INTO divitap.groups (id, name, created_by) VALUES ('e2000000-0000-0000-0000-0000000000e2', 'Home', 'e0000000-0000-0000-0000-0000000000e1');
INSERT INTO divitap.group_members (id, group_id, user_id, role, display_name)
  VALUES ('e3000000-0000-0000-0000-0000000000e3', 'e2000000-0000-0000-0000-0000000000e2', 'e0000000-0000-0000-0000-0000000000e1', 'owner', 'Erin Owner');
-- A member who joined before the fix, with no name.
INSERT INTO divitap.group_members (id, group_id, user_id, role)
  VALUES ('e3000000-0000-0000-0000-0000000000e4', 'e2000000-0000-0000-0000-0000000000e2', 'f0000000-0000-0000-0000-0000000000f2', 'member');

SELECT pg_temp.as_user('e0000000-0000-0000-0000-0000000000e1');
SELECT set_config('test.tok', divitap.create_group_invite('e2000000-0000-0000-0000-0000000000e2', 'link'), true);
RESET ROLE;
SELECT pg_temp.as_user('f0000000-0000-0000-0000-0000000000f1');
SELECT divitap.accept_group_invite(current_setting('test.tok'));
RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM divitap.group_members
                 WHERE group_id = 'e2000000-0000-0000-0000-0000000000e2'
                   AND user_id = 'f0000000-0000-0000-0000-0000000000f1' AND display_name = 'Agni Patel') THEN
    RAISE EXCEPTION 'FAIL: joined member has no name';
  END IF;
  -- Same backfill the migration runs, on the nameless row above.
  UPDATE divitap.group_members SET display_name = divitap.account_display_name(user_id)
  WHERE user_id IS NOT NULL AND display_name IS NULL;
  IF (SELECT display_name FROM divitap.group_members WHERE id = 'e3000000-0000-0000-0000-0000000000e4') IS DISTINCT FROM 'Member' THEN
    RAISE EXCEPTION 'FAIL: backfill did not name the old member';
  END IF;
  RAISE NOTICE 'member_names_test: all checks passed';
END $$;

-- Removing a friend: the owner can set removed_at; the row stays for past expenses.
INSERT INTO divitap.friends (id, owner_user_id, display_name) VALUES ('e4000000-0000-0000-0000-0000000000e5', 'e0000000-0000-0000-0000-0000000000e1', 'Sam');
SELECT pg_temp.as_user('e0000000-0000-0000-0000-0000000000e1');
UPDATE divitap.friends SET removed_at = NOW() WHERE id = 'e4000000-0000-0000-0000-0000000000e5';
RESET ROLE;
DO $$
BEGIN
  IF (SELECT removed_at FROM divitap.friends WHERE id = 'e4000000-0000-0000-0000-0000000000e5') IS NULL THEN
    RAISE EXCEPTION 'FAIL: owner could not remove a friend';
  END IF;
  RAISE NOTICE 'remove friend: passed';
END $$;

ROLLBACK;
