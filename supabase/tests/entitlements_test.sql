-- entitlements: an owner reads only their own row; clients cannot write; anon sees nothing.
BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('f1000000-0000-0000-0000-0000000000f1', 'ent-a@example.com', NOW()),
  ('f1000000-0000-0000-0000-0000000000f2', 'ent-b@example.com', NOW())
ON CONFLICT (id) DO NOTHING;
-- The table owner (the service path) may write.
INSERT INTO divitap.entitlements (user_id, tier, source) VALUES
  ('f1000000-0000-0000-0000-0000000000f1', 'premium', 'manual'),
  ('f1000000-0000-0000-0000-0000000000f2', 'free', 'none');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'f1000000-0000-0000-0000-0000000000f1', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM divitap.entitlements) <> 1
     OR NOT EXISTS (SELECT 1 FROM divitap.entitlements WHERE user_id = 'f1000000-0000-0000-0000-0000000000f1' AND tier = 'premium') THEN
    RAISE EXCEPTION 'owner must see exactly their own row';
  END IF;
  BEGIN
    UPDATE divitap.entitlements SET tier = 'premium' WHERE user_id = 'f1000000-0000-0000-0000-0000000000f2';
    RAISE EXCEPTION 'client update was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO divitap.entitlements (user_id, tier) VALUES (gen_random_uuid(), 'premium');
    RAISE EXCEPTION 'client insert was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM divitap.entitlements;
    RAISE EXCEPTION 'client delete was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM divitap.entitlements;
    RAISE EXCEPTION 'anon could read entitlements';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;
