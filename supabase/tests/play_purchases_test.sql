-- play_purchases: clients reach nothing; the plan follows all purchases of the account; a purchase cannot change account.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('f2000000-0000-0000-0000-0000000000f1', 'play-a@example.com', NOW()),
  ('f2000000-0000-0000-0000-0000000000f2', 'play-b@example.com', NOW()),
  ('f2000000-0000-0000-0000-0000000000f3', 'play-c@example.com', NOW())
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE a UUID := 'f2000000-0000-0000-0000-0000000000f1'; b UUID := 'f2000000-0000-0000-0000-0000000000f2'; c UUID := 'f2000000-0000-0000-0000-0000000000f3';
BEGIN
  IF divitap.record_play_purchase('monthly', a, 'premium', true, NOW() + INTERVAL '1 month') <> 'premium' THEN RAISE EXCEPTION 'active purchase gave no plan'; END IF;
  PERFORM divitap.record_play_purchase('yearly', a, 'premium', true, NOW() + INTERVAL '1 year');
  IF divitap.record_play_purchase('monthly', a, 'premium', false, NOW()) <> 'premium' THEN RAISE EXCEPTION 'the old purchase ended the new plan'; END IF;
  IF (SELECT expires_at FROM divitap.entitlements WHERE user_id = a) < NOW() + INTERVAL '11 months' THEN RAISE EXCEPTION 'plan does not follow the yearly purchase'; END IF;
  IF divitap.play_purchase_owner('yearly') <> a OR divitap.play_purchase_owner('unknown') IS NOT NULL THEN RAISE EXCEPTION 'wrong owner'; END IF;
  BEGIN
    PERFORM divitap.record_play_purchase('yearly', b, 'premium', true, NOW() + INTERVAL '1 year');
    RAISE EXCEPTION 'a purchase moved to another account';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM divitap.entitlements WHERE user_id = b) THEN RAISE EXCEPTION 'the other account got a plan'; END IF;
  -- A refund ends it.
  IF divitap.record_play_purchase('yearly', a, 'premium', false, NOW()) <> 'free' THEN RAISE EXCEPTION 'a refund kept the plan'; END IF;
  -- A plan given by hand survives a purchase that ended.
  INSERT INTO divitap.entitlements (user_id, tier, source) VALUES (c, 'premium', 'manual');
  PERFORM divitap.record_play_purchase('old', c, 'premium', false, NOW());
  IF (SELECT tier FROM divitap.entitlements WHERE user_id = c) <> 'premium' THEN RAISE EXCEPTION 'a plan given by hand was removed'; END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'f2000000-0000-0000-0000-0000000000f1', true);
DO $$
BEGIN
  BEGIN PERFORM 1 FROM divitap.play_purchases; RAISE EXCEPTION 'a client read purchases';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM divitap.record_play_purchase('fake', 'f2000000-0000-0000-0000-0000000000f1', 'premium', true, NOW() + INTERVAL '9 years'); RAISE EXCEPTION 'a client gave itself a plan';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM divitap.play_purchase_owner('yearly'); RAISE EXCEPTION 'a client looked up an owner';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
