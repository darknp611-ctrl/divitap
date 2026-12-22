-- Attack tests for 20261222000017_audit_hardening.sql. Runs in a rolled-back transaction.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('d1000000-0000-0000-0000-00000000000a', 'audit-a@example.com'),
  ('d1000000-0000-0000-0000-00000000000b', 'audit-b@example.com'),
  ('d1000000-0000-0000-0000-00000000000c', 'audit-c@example.com');

CREATE FUNCTION pg_temp.as_user(uid UUID) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
END $$;

-- The statement must fail with this error text, so an unrelated error cannot pass.
CREATE FUNCTION pg_temp.expect_error(label TEXT, stmt TEXT, expected TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  msg TEXT;
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    msg := SQLERRM;
  END;
  IF msg IS NULL THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: %', label;
  END IF;
  IF msg NOT ILIKE '%' || expected || '%' THEN
    RAISE EXCEPTION '% failed for another reason: %', label, msg;
  END IF;
END $$;

-- 1. A removed member cannot use an invitation they made earlier ---------------------------------------
SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000a');
INSERT INTO divitap.groups (id, name, created_by) VALUES ('d2000000-0000-0000-0000-000000000001', 'Audit', 'd1000000-0000-0000-0000-00000000000a');
INSERT INTO divitap.group_members (id, group_id, user_id, role)
VALUES ('d3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-00000000000a', 'owner');
SELECT set_config('a.t1', divitap.create_group_invite('d2000000-0000-0000-0000-000000000001', 'link'), true);

SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000b');
SELECT divitap.accept_group_invite(current_setting('a.t1'));
SELECT set_config('a.t2', divitap.create_group_invite('d2000000-0000-0000-0000-000000000001', 'link'), true);

SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000a');
SELECT set_config('a.t3', divitap.create_group_invite('d2000000-0000-0000-0000-000000000001', 'link'), true);
UPDATE divitap.group_members SET left_at = NOW()
WHERE group_id = 'd2000000-0000-0000-0000-000000000001' AND user_id = 'd1000000-0000-0000-0000-00000000000b';

SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000b');
SELECT pg_temp.expect_error('a removed member rejoins with their own link',
  format('SELECT divitap.accept_group_invite(%L)', current_setting('a.t2')), 'not valid any more');
SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000c');
SELECT pg_temp.expect_error('a stranger joins with a removed member''s link',
  format('SELECT divitap.accept_group_invite(%L)', current_setting('a.t2')), 'not valid any more');

-- The second guard, on its own: an invitation that survived (accept and removal at the same moment).
RESET ROLE;
INSERT INTO divitap.group_invites (group_id, channel, token_hash, invited_by)
VALUES ('d2000000-0000-0000-0000-000000000001', 'link', divitap.invite_token_hash('SURVIVOR'), 'd1000000-0000-0000-0000-00000000000b');
SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000b');
SELECT pg_temp.expect_error('a leftover invitation still works', 'SELECT divitap.accept_group_invite(''SURVIVOR'')', 'not valid any more');

-- An invitation from someone who is still a member keeps working.
SELECT divitap.accept_group_invite(current_setting('a.t3'));
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM divitap.groups WHERE id = 'd2000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'a proper invitation did not let the member back in';
  END IF;
END $$;

-- 2. Balance links -----------------------------------------------------------------------------------------
SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000a');
INSERT INTO divitap.balance_share_links (id, share_token, owner_user_id, group_id, title, currency, summary_json)
VALUES ('d4000000-0000-0000-0000-000000000001', 'jvr_audit_token', 'd1000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-000000000001', 'T', 'USD', '[]');
DO $$
DECLARE
  stored TEXT;
BEGIN
  SELECT share_token INTO stored FROM divitap.balance_share_links WHERE id = 'd4000000-0000-0000-0000-000000000001';
  IF stored !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'the token is stored in readable form';
  END IF;
  IF (SELECT COUNT(*) FROM divitap.get_readonly_balance_link('jvr_audit_token')) <> 1 THEN
    RAISE EXCEPTION 'the link does not open with its token';
  END IF;
  IF (SELECT COUNT(*) FROM divitap.get_readonly_balance_link(stored)) <> 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: the stored hash opens the link';
  END IF;

  UPDATE divitap.balance_share_links SET expires_at = NOW() + INTERVAL '10 years' WHERE id = 'd4000000-0000-0000-0000-000000000001';
  IF (SELECT expires_at FROM divitap.balance_share_links WHERE id = 'd4000000-0000-0000-0000-000000000001') > NOW() + INTERVAL '91 days' THEN
    RAISE EXCEPTION 'an update can make a link live for years';
  END IF;
END $$;
SELECT pg_temp.expect_error('grow the summary with an update',
  'UPDATE divitap.balance_share_links SET summary_json = to_jsonb(repeat(''x'', 60000)) WHERE id = ''d4000000-0000-0000-0000-000000000001''', 'too large');

SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000b');
DO $$
DECLARE
  n INT;
BEGIN
  UPDATE divitap.balance_share_links SET revoked_at = NOW() WHERE id = 'd4000000-0000-0000-0000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN
    RAISE EXCEPTION 'ATTACK SUCCEEDED: another member revoked the link';
  END IF;
END $$;
SELECT pg_temp.as_user('d1000000-0000-0000-0000-00000000000a');
UPDATE divitap.balance_share_links SET revoked_at = NOW() WHERE id = 'd4000000-0000-0000-0000-000000000001';
DO $$
BEGIN
  IF (SELECT COUNT(*) FROM divitap.get_readonly_balance_link('jvr_audit_token')) <> 0 THEN
    RAISE EXCEPTION 'a revoked link still opens';
  END IF;
END $$;

-- 3. Settlements can be deleted, and a slow phone clock does not lose a change --------------------------------
INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, group_id, created_by, amount_minor, currency, description, payers_json, splits_json)
VALUES ('d5000000-0000-0000-0000-000000000001', 'audit-s1', 'SETTLEMENT', 'd2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-00000000000a', 500, 'EUR', 's',
        '[{"participantId":"d1000000-0000-0000-0000-00000000000a","paidMinor":500}]',
        '[{"participantId":"d1000000-0000-0000-0000-00000000000b","shareMinor":500}]');
DO $$
BEGIN
  IF divitap.member_is_settled('d3000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'an open settlement should leave a balance';
  END IF;
END $$;
SELECT pg_temp.expect_error('edit a settlement', $q$
  INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, target_entry_id, group_id, created_by, amount_minor, currency, description, payers_json, splits_json)
  VALUES ('d5000000-0000-0000-0000-000000000003', 'audit-s3', 'EDIT', 'd5000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-00000000000a', 500, 'EUR', 's',
          '[{"participantId":"d1000000-0000-0000-0000-00000000000a","paidMinor":500}]',
          '[{"participantId":"d1000000-0000-0000-0000-00000000000b","shareMinor":500}]')$q$, 'can only target an expense');
INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, target_entry_id, group_id, created_by, amount_minor, currency, description, payers_json, splits_json, created_at)
VALUES ('d5000000-0000-0000-0000-000000000002', 'audit-s2', 'DELETE', 'd5000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-00000000000a', 0, 'EUR', 'd', '[]', '[]', '2020-01-01');
DO $$
BEGIN
  IF NOT divitap.member_is_settled('d3000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'a deleted settlement still counts';
  END IF;
END $$;

-- 4. Clients cannot delete shared rows ---------------------------------------------------------------------------
SELECT pg_temp.expect_error('delete a group', 'DELETE FROM divitap.groups WHERE id = ''d2000000-0000-0000-0000-000000000001''', 'permission denied');
SELECT pg_temp.expect_error('delete a member', 'DELETE FROM divitap.group_members WHERE id = ''d3000000-0000-0000-0000-000000000001''', 'permission denied');

RESET ROLE;
ROLLBACK;
