-- DRAFT (W8): which plan a user is on. Not applied to any hosted project; review, then `supabase db push`.
-- The app never writes this table. A trusted server path (service role, e.g. a store-receipt webhook) is the only writer.
-- Rollback: remove the table with `drop table divitap.entitlements` (nothing else depends on it).
CREATE TABLE IF NOT EXISTS divitap.entitlements (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'premium')),
  source TEXT NOT NULL DEFAULT 'none' CHECK (source IN ('none', 'google_play', 'app_store', 'manual')),
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE divitap.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.entitlements FORCE ROW LEVEL SECURITY;

-- Owner reads their own row. No INSERT/UPDATE/DELETE policy exists, so those are denied for clients.
DROP POLICY IF EXISTS entitlements_owner_select ON divitap.entitlements;
CREATE POLICY entitlements_owner_select ON divitap.entitlements
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Earlier migrations grant write access on every table to authenticated; take it away here and keep anon out.
REVOKE ALL ON divitap.entitlements FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON divitap.entitlements FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON divitap.entitlements FROM authenticated';
    EXECUTE 'GRANT SELECT ON divitap.entitlements TO authenticated';
  END IF;
END $$;
