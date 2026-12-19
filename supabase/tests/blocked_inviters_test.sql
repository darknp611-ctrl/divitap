-- Block list: each person sees and edits only their own blocks, and anonymous callers see nothing.
-- Runs in a rolled-back transaction.

BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('d0000000-0000-0000-0000-00000000000a', 'block-a@example.com'),
  ('d0000000-0000-0000-0000-00000000000b', 'block-b@example.com'),
  ('d0000000-0000-0000-0000-00000000000c', 'block-c@example.com')
ON CONFLICT (id) DO NOTHING;

INSERT INTO divitap.blocked_inviters (blocker_id, blocked_id)
  VALUES ('d0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000c');

CREATE FUNCTION pg_temp.expect_denied(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
  BEGIN
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR raise_exception OR check_violation OR foreign_key_violation THEN
    RETURN;
  END;
  IF n > 0 THEN RAISE EXCEPTION 'ATTACK SUCCEEDED: % (% rows)', label, n; END IF;
END $$;

-- B is signed in.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'd0000000-0000-0000-0000-00000000000b', true);
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM divitap.blocked_inviters) <> 0 THEN
    RAISE EXCEPTION 'B can see A''s block list';
  END IF;
  PERFORM pg_temp.expect_denied('B deletes A block', 'DELETE FROM divitap.blocked_inviters WHERE blocker_id = ''d0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('B changes A block', 'UPDATE divitap.blocked_inviters SET blocked_id = ''d0000000-0000-0000-0000-00000000000b'' WHERE blocker_id = ''d0000000-0000-0000-0000-00000000000a''');
  PERFORM pg_temp.expect_denied('B writes a block as A', 'INSERT INTO divitap.blocked_inviters (blocker_id, blocked_id) VALUES (''d0000000-0000-0000-0000-00000000000a'', ''d0000000-0000-0000-0000-00000000000b'')');
  -- B can block for themselves.
  INSERT INTO divitap.blocked_inviters (blocker_id, blocked_id)
    VALUES ('d0000000-0000-0000-0000-00000000000b', 'd0000000-0000-0000-0000-00000000000c');
  IF (SELECT COUNT(*) FROM divitap.blocked_inviters) <> 1 THEN
    RAISE EXCEPTION 'B should see exactly their own block';
  END IF;
END $$;

-- A still has their block, untouched.
RESET ROLE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM divitap.blocked_inviters WHERE blocker_id = 'd0000000-0000-0000-0000-00000000000a') THEN
    RAISE EXCEPTION 'A''s block was removed by B';
  END IF;
END $$;

-- Anonymous callers get nothing.
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
DO $$
BEGIN
  PERFORM pg_temp.expect_denied('anon reads blocks', 'SELECT 1 FROM divitap.blocked_inviters');
END $$;

ROLLBACK;
