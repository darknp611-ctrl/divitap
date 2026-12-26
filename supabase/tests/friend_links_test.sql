-- A friend links their account with a one-time code; nobody else can. Rolled back at the end.
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a1000000-0000-0000-0000-000000000022', 'link-a@example.com', '{"full_name":"Avery"}'),
  ('b1000000-0000-0000-0000-000000000022', 'link-b@example.com', '{"full_name":"Blake"}'),
  ('c1000000-0000-0000-0000-000000000022', 'link-c@example.com', '{"full_name":"Casey"}')
ON CONFLICT (id) DO NOTHING;

CREATE FUNCTION pg_temp.sign_in(p_user TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', format('{"sub":"%s1000000-0000-0000-0000-000000000022","role":"authenticated"}', p_user), true);
  SELECT set_config('request.jwt.claim.sub', p_user || '1000000-0000-0000-0000-000000000022', true);
$$;
CREATE FUNCTION pg_temp.entry(p_id UUID, p_by UUID, p_other UUID) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, friend_link_id, created_by, counterparty_user_id, amount_minor, currency, payers_json, splits_json, description)
  VALUES (p_id, p_id::text, 'EXPENSE', 'f1000000-0000-0000-0000-000000000022', p_by, p_other, 500, 'CAD',
    jsonb_build_array(jsonb_build_object('participantId', p_by, 'paidMinor', 500)),
    '[{"participantId":"f1000000-0000-0000-0000-000000000022","shareMinor":500}]', 'Lunch');
$$;
-- Runs a statement that must fail with one of the usual refusals.
CREATE FUNCTION pg_temp.refused(p_what TEXT, p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN insufficient_privilege OR check_violation OR unique_violation OR no_data_found THEN RETURN;
  END;
  RAISE EXCEPTION 'NOT REFUSED: %', p_what;
END $$;
CREATE TEMP TABLE codes (name TEXT, token TEXT);
GRANT ALL ON codes TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.sign_in('a');
INSERT INTO divitap.friends (id, owner_user_id, display_name) VALUES
  ('f1000000-0000-0000-0000-000000000022', 'a1000000-0000-0000-0000-000000000022', 'B from work'),
  ('f2000000-0000-0000-0000-000000000022', 'a1000000-0000-0000-0000-000000000022', 'B again');
SELECT pg_temp.entry('e1000000-0000-0000-0000-000000000022', 'a1000000-0000-0000-0000-000000000022', NULL);
SELECT pg_temp.refused('naming an account without its consent',
  $q$UPDATE divitap.friends SET friend_user_id = 'b1000000-0000-0000-0000-000000000022' WHERE id = 'f1000000-0000-0000-0000-000000000022'$q$);
INSERT INTO codes SELECT 'old', divitap.create_friend_invite('f1000000-0000-0000-0000-000000000022');
INSERT INTO codes SELECT 'new', divitap.create_friend_invite('f1000000-0000-0000-0000-000000000022');
INSERT INTO codes SELECT 'again', divitap.create_friend_invite('f2000000-0000-0000-0000-000000000022');
SELECT pg_temp.refused('accepting your own code', $q$SELECT divitap.accept_friend_invite((SELECT token FROM codes WHERE name = 'new'))$q$);
SELECT pg_temp.refused('reading the codes table', 'SELECT * FROM divitap.friend_invites');

SELECT pg_temp.sign_in('b');
SELECT pg_temp.refused('making a code for someone else''s friend', $q$SELECT divitap.create_friend_invite('f1000000-0000-0000-0000-000000000022')$q$);
SELECT pg_temp.refused('a replaced code', $q$SELECT divitap.accept_friend_invite((SELECT token FROM codes WHERE name = 'old'))$q$);
SELECT divitap.accept_friend_invite((SELECT token FROM codes WHERE name = 'new'));
SELECT pg_temp.refused('a second link to the same person', $q$SELECT divitap.accept_friend_invite((SELECT token FROM codes WHERE name = 'again'))$q$);
SELECT pg_temp.entry('e2000000-0000-0000-0000-000000000022', 'b1000000-0000-0000-0000-000000000022', 'a1000000-0000-0000-0000-000000000022');
DO $$
BEGIN
  IF (SELECT count(*) FROM divitap.ledger_entries WHERE friend_link_id = 'f1000000-0000-0000-0000-000000000022') <> 2 THEN
    RAISE EXCEPTION 'the linked friend does not see the shared entries';
  END IF;
  IF (SELECT owner_name FROM divitap.friends WHERE id = 'f1000000-0000-0000-0000-000000000022') IS DISTINCT FROM 'Avery' THEN
    RAISE EXCEPTION 'the linked friend does not see the owner''s name';
  END IF;
END $$;
SELECT pg_temp.refused('the friend renaming the row', $q$UPDATE divitap.friends SET display_name = 'x' WHERE id = 'f1000000-0000-0000-0000-000000000022'$q$);
SELECT pg_temp.refused('the friend removing it from the owner''s list', $q$UPDATE divitap.friends SET removed_at = NOW() WHERE id = 'f1000000-0000-0000-0000-000000000022'$q$);

SELECT pg_temp.sign_in('c');
SELECT pg_temp.refused('a used code', $q$SELECT divitap.accept_friend_invite((SELECT token FROM codes WHERE name = 'new'))$q$);
SELECT pg_temp.refused('a stranger adding to the link', $q$SELECT pg_temp.entry('e3000000-0000-0000-0000-000000000022', 'c1000000-0000-0000-0000-000000000022', NULL)$q$);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM divitap.ledger_entries WHERE friend_link_id = 'f1000000-0000-0000-0000-000000000022')
     OR EXISTS (SELECT 1 FROM divitap.friends WHERE id = 'f1000000-0000-0000-0000-000000000022') THEN
    RAISE EXCEPTION 'a stranger can read the link';
  END IF;
END $$;

SELECT pg_temp.sign_in('a');
DO $$
BEGIN
  IF (SELECT count(*) FROM divitap.ledger_entries WHERE friend_link_id = 'f1000000-0000-0000-0000-000000000022') <> 2 THEN
    RAISE EXCEPTION 'the owner does not see what the friend added';
  END IF;
END $$;
RESET ROLE;
UPDATE divitap.profiles SET avatar_visibility = 'contacts', avatar = id::text || '/a0.jpg'
  WHERE id IN ('a1000000-0000-0000-0000-000000000022', 'b1000000-0000-0000-0000-000000000022');
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT divitap.can_see_avatar('b1000000-0000-0000-0000-000000000022') THEN
    RAISE EXCEPTION 'the owner does not see the picture of a friend who linked';
  END IF;
END $$;
SELECT pg_temp.refused('the owner leaving on the friend''s behalf', $q$UPDATE divitap.friends SET friend_removed_at = NOW() WHERE id = 'f1000000-0000-0000-0000-000000000022'$q$);

SELECT pg_temp.sign_in('b');
UPDATE divitap.friends SET friend_removed_at = NOW() WHERE id = 'f1000000-0000-0000-0000-000000000022';
SELECT pg_temp.refused('adding after leaving', $q$SELECT pg_temp.entry('e4000000-0000-0000-0000-000000000022', 'b1000000-0000-0000-0000-000000000022', NULL)$q$);

SELECT pg_temp.sign_in('a');
UPDATE divitap.friends SET removed_at = NOW() WHERE id = 'f2000000-0000-0000-0000-000000000022';
SELECT pg_temp.sign_in('c');
SELECT pg_temp.refused('a code for a removed friend', $q$SELECT divitap.accept_friend_invite((SELECT token FROM codes WHERE name = 'again'))$q$);
ROLLBACK;
