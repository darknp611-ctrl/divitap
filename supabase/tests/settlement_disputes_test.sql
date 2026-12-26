-- Payments can be disputed and undone but not edited; an edited personal entry is downloaded again. Rolled back at the end.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('a1000000-0000-0000-0000-000000000021', 'dispute-a@example.com'),
  ('b1000000-0000-0000-0000-000000000021', 'dispute-b@example.com')
ON CONFLICT (id) DO NOTHING;
INSERT INTO divitap.groups (id, name, created_by) VALUES ('a2000000-0000-0000-0000-000000000021', 'Flat', 'a1000000-0000-0000-0000-000000000021');
INSERT INTO divitap.group_members (id, group_id, user_id, role) VALUES
  ('a3000000-0000-0000-0000-000000000021', 'a2000000-0000-0000-0000-000000000021', 'a1000000-0000-0000-0000-000000000021', 'owner'),
  ('b3000000-0000-0000-0000-000000000021', 'a2000000-0000-0000-0000-000000000021', 'b1000000-0000-0000-0000-000000000021', 'member');

CREATE FUNCTION pg_temp.entry(p_id UUID, p_kind TEXT, p_target UUID, p_by UUID) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO divitap.ledger_entries (id, idempotency_key, entry_kind, target_entry_id, group_id, created_by, amount_minor, currency, payers_json, splits_json, description)
  VALUES (p_id, p_id::text, p_kind, p_target, 'a2000000-0000-0000-0000-000000000021', p_by,
    CASE WHEN p_kind = 'SETTLEMENT' THEN 500 ELSE 0 END, 'CAD',
    CASE WHEN p_kind = 'SETTLEMENT' THEN '[{"participantId":"a1000000-0000-0000-0000-000000000021","paidMinor":500}]' ELSE '[]' END::jsonb,
    CASE WHEN p_kind = 'SETTLEMENT' THEN '[{"participantId":"b1000000-0000-0000-0000-000000000021","shareMinor":500}]' ELSE '[]' END::jsonb, 'Cash');
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000021","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'a1000000-0000-0000-0000-000000000021', true);
SELECT pg_temp.entry('c1000000-0000-0000-0000-000000000021', 'SETTLEMENT', NULL, 'a1000000-0000-0000-0000-000000000021');

SELECT set_config('request.jwt.claims', '{"sub":"b1000000-0000-0000-0000-000000000021","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000021', true);
SELECT pg_temp.entry('c2000000-0000-0000-0000-000000000021', 'DISPUTE_OPEN', 'c1000000-0000-0000-0000-000000000021', 'b1000000-0000-0000-0000-000000000021');
SELECT pg_temp.entry('c3000000-0000-0000-0000-000000000021', 'DISPUTE_RESOLVE', 'c1000000-0000-0000-0000-000000000021', 'b1000000-0000-0000-0000-000000000021');
DO $$
BEGIN
  BEGIN
    PERFORM pg_temp.entry('c4000000-0000-0000-0000-000000000021', 'EDIT', 'c1000000-0000-0000-0000-000000000021', 'b1000000-0000-0000-0000-000000000021');
  EXCEPTION WHEN check_violation THEN RETURN;
  END;
  RAISE EXCEPTION 'NOT REFUSED: editing a settlement';
END $$;
SELECT pg_temp.entry('c5000000-0000-0000-0000-000000000021', 'DELETE', 'c1000000-0000-0000-0000-000000000021', 'b1000000-0000-0000-0000-000000000021');
DO $$
BEGIN
  BEGIN
    PERFORM pg_temp.entry('c6000000-0000-0000-0000-000000000021', 'DISPUTE_OPEN', 'c5000000-0000-0000-0000-000000000021', 'b1000000-0000-0000-0000-000000000021');
  EXCEPTION WHEN check_violation THEN RETURN;
  END;
  RAISE EXCEPTION 'NOT REFUSED: disputing a deletion';
END $$;

INSERT INTO divitap.personal_spaces (id, owner_user_id, name, currency)
  VALUES ('d1000000-0000-0000-0000-000000000021', 'b1000000-0000-0000-0000-000000000021', 'Wallet', 'CAD');
INSERT INTO divitap.personal_entries (idempotency_key, space_id, owner_user_id, amount_minor, currency, category, merchant, month_key, received_at)
  VALUES ('edit-21', 'd1000000-0000-0000-0000-000000000021', 'b1000000-0000-0000-0000-000000000021', 100, 'CAD', 'General', 'Shop', '2026-12', '2026-01-01');
UPDATE divitap.personal_entries SET amount_minor = 200 WHERE idempotency_key = 'edit-21';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM divitap.personal_entries WHERE idempotency_key = 'edit-21' AND amount_minor = 200 AND received_at > '2026-12-01') THEN
    RAISE EXCEPTION 'FAILED: an edited entry counts as received again';
  END IF;
END $$;
ROLLBACK;
