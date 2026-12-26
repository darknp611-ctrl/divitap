-- Google Play subscriptions. Only the Edge Function `play-billing` (service role) can use any of this.
-- Rollback: drop the two functions, then the table; people keep the plan already in `entitlements` until it ends.
CREATE TABLE divitap.play_purchases (
  purchase_token TEXT PRIMARY KEY CHECK (length(purchase_token) BETWEEN 1 AND 2000),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  active BOOLEAN NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX play_purchases_user_idx ON divitap.play_purchases (user_id);
COMMENT ON TABLE divitap.play_purchases IS 'Google Play subscriptions and the account each belongs to. No policies: clients see nothing.';

ALTER TABLE divitap.play_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.play_purchases FORCE ROW LEVEL SECURITY;

-- Which account a purchase belongs to; NULL when it was never registered.
CREATE FUNCTION divitap.play_purchase_owner(p_token TEXT) RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = divitap, public, pg_temp AS $$
  SELECT user_id FROM divitap.play_purchases WHERE purchase_token = p_token
$$;

-- Saves what Google said about a purchase, then sets the plan from all of the account's purchases: after a change from
-- monthly to yearly, the old purchase ending must not end the plan. A purchase never moves to another account.
CREATE FUNCTION divitap.record_play_purchase(p_token TEXT, p_user UUID, p_product TEXT, p_active BOOLEAN, p_expires TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = divitap, public, pg_temp AS $$
DECLARE
  v_until TIMESTAMPTZ;
  v_tier TEXT;
BEGIN
  -- One at a time per account: a notification and the app can arrive together.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text, 23));
  INSERT INTO divitap.play_purchases AS p (purchase_token, user_id, product_id, active, expires_at)
  VALUES (p_token, p_user, p_product, p_active, p_expires)
  ON CONFLICT (purchase_token) DO UPDATE
    SET product_id = EXCLUDED.product_id, active = EXCLUDED.active, expires_at = EXCLUDED.expires_at, updated_at = NOW()
    WHERE p.user_id = EXCLUDED.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'purchase belongs to another account' USING ERRCODE = '42501';
  END IF;

  SELECT MAX(expires_at) INTO v_until FROM divitap.play_purchases WHERE user_id = p_user AND active AND expires_at > NOW();
  v_tier := CASE WHEN v_until IS NULL THEN 'free' ELSE 'premium' END;
  -- A plan given by hand stays as it is.
  INSERT INTO divitap.entitlements AS e (user_id, tier, source, expires_at, updated_at)
  VALUES (p_user, v_tier, 'google_play', v_until, NOW())
  ON CONFLICT (user_id) DO UPDATE
    SET tier = EXCLUDED.tier, source = EXCLUDED.source, expires_at = EXCLUDED.expires_at, updated_at = NOW()
    WHERE e.source IN ('none', 'google_play');
  RETURN v_tier;
END $$;

REVOKE ALL ON divitap.play_purchases FROM PUBLIC;
REVOKE ALL ON FUNCTION divitap.play_purchase_owner(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION divitap.record_play_purchase(TEXT, UUID, TEXT, BOOLEAN, TIMESTAMPTZ) FROM PUBLIC;
DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON divitap.play_purchases FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION divitap.play_purchase_owner(TEXT) FROM %I', r);
      EXECUTE format('REVOKE ALL ON FUNCTION divitap.record_play_purchase(TEXT, UUID, TEXT, BOOLEAN, TIMESTAMPTZ) FROM %I', r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT USAGE ON SCHEMA divitap TO service_role;
    GRANT EXECUTE ON FUNCTION divitap.play_purchase_owner(TEXT) TO service_role;
    GRANT EXECUTE ON FUNCTION divitap.record_play_purchase(TEXT, UUID, TEXT, BOOLEAN, TIMESTAMPTZ) TO service_role;
  END IF;
END $$;
