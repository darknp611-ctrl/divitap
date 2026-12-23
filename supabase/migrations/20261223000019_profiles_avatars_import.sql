-- Profile picture in a private bucket, saving your own name and picture, and an all-or-nothing import.
-- Additive: no existing row changes. Rollback (new migration): drop the functions, the trigger, the four avatars_* policies
-- and profiles.avatar; empty and remove the bucket through the Storage API.

-- 1. The picture: one of the app's own drawings, or a file in the owner's own folder.
ALTER TABLE divitap.profiles ADD COLUMN IF NOT EXISTS avatar TEXT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_avatar_ok') THEN
    ALTER TABLE divitap.profiles ADD CONSTRAINT profiles_avatar_ok CHECK (
      avatar IS NULL OR avatar ~ '^preset:[0-9]{1,2}$' OR avatar ~ ('^' || id::text || '/a[0-9]\.jpg$')
    );
  END IF;
END $$;
COMMENT ON COLUMN divitap.profiles.avatar IS 'preset:<n>, or <owner id>/a<0-9>.jpg in the private avatars bucket. Only the owner can read it.';

-- 2. The bucket. Plain Postgres has no storage schema.
DO $$
DECLARE
  own CONSTANT TEXT := $p$bucket_id = 'avatars' AND name ~ ('^' || (SELECT auth.uid())::text || '/a[0-9]\.jpg$')$p$; -- ten names, so ten files at most
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('avatars', 'avatars', FALSE, 524288, ARRAY['image/jpeg'])
  ON CONFLICT (id) DO UPDATE
    SET public = FALSE, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

  DROP POLICY IF EXISTS avatars_select ON storage.objects;
  DROP POLICY IF EXISTS avatars_insert ON storage.objects;
  DROP POLICY IF EXISTS avatars_update ON storage.objects;
  DROP POLICY IF EXISTS avatars_delete ON storage.objects;
  EXECUTE format('CREATE POLICY avatars_select ON storage.objects FOR SELECT TO authenticated USING (%s)', own);
  EXECUTE format('CREATE POLICY avatars_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (%s)', own);
  EXECUTE format('CREATE POLICY avatars_update ON storage.objects FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', own, own);
  EXECUTE format('CREATE POLICY avatars_delete ON storage.objects FOR DELETE TO authenticated USING (%s)', own);
END $$;

-- 3. A deleted account keeps no picture. The app removes the file first, through the Storage API.
CREATE OR REPLACE FUNCTION divitap.clear_avatar_of_deleted()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = divitap, public, pg_temp
AS $$
BEGIN
  NEW.avatar := NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_profiles_deleted_avatar ON divitap.profiles;
CREATE TRIGGER trg_profiles_deleted_avatar BEFORE UPDATE ON divitap.profiles
FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION divitap.clear_avatar_of_deleted();

-- 4. Saves the caller's own name and picture. Runs as the caller, so row-level security still applies.
CREATE OR REPLACE FUNCTION divitap.save_my_profile(p_name TEXT, p_avatar TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = divitap, public, pg_temp
AS $$
DECLARE
  uid UUID := auth.uid();
  clean TEXT := btrim(p_name);
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF clean IS NULL OR char_length(clean) NOT BETWEEN 1 AND 80 OR clean ~* '(https?://|www\.)' THEN
    RAISE EXCEPTION 'Name must be 1 to 80 characters without a link' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE divitap.profiles SET display_name = clean, avatar = p_avatar WHERE id = uid AND deleted_at IS NULL;
  IF NOT FOUND THEN
    INSERT INTO divitap.profiles (id, display_name, avatar) VALUES (uid, clean, p_avatar);
  END IF;
  -- Groups show the name on the member row.
  UPDATE divitap.group_members SET display_name = clean
  WHERE user_id = uid AND left_at IS NULL AND display_name IS DISTINCT FROM clean;
END;
$$;

-- 5. Import: every row or none. Runs as the caller, so the same policies, triggers and limits apply as for single rows.
CREATE OR REPLACE FUNCTION divitap.import_batch(payload JSONB)
RETURNS INT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = divitap, public, pg_temp
AS $$
DECLARE
  r JSONB;
  n INT := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF COALESCE(jsonb_array_length(payload -> 'entries'), 0) NOT BETWEEN 1 AND 2000
     OR COALESCE(jsonb_array_length(payload -> 'groups'), 0) > 1
     OR COALESCE(jsonb_array_length(payload -> 'members'), 0) > 50
     OR COALESCE(jsonb_array_length(payload -> 'friends'), 0) > 200 THEN
    RAISE EXCEPTION 'Import is empty or too large' USING ERRCODE = 'check_violation';
  END IF;

  -- One row per statement: the member policy must see the caller's own row before the others are added.
  -- ON CONFLICT without a target: repeating a batch that already arrived changes nothing.
  FOR r IN SELECT value FROM jsonb_array_elements(COALESCE(payload -> 'groups', '[]')) LOOP
    INSERT INTO divitap.groups (id, name, created_by, group_mode, trip_currency, created_at)
    SELECT id, name, created_by, group_mode, trip_currency, created_at FROM jsonb_populate_record(NULL::divitap.groups, r)
    ON CONFLICT DO NOTHING;
  END LOOP;
  FOR r IN SELECT value FROM jsonb_array_elements(COALESCE(payload -> 'members', '[]')) LOOP
    INSERT INTO divitap.group_members (id, group_id, user_id, display_name, placeholder_name, role, joined_at)
    SELECT id, group_id, user_id, display_name, placeholder_name, role, joined_at FROM jsonb_populate_record(NULL::divitap.group_members, r)
    ON CONFLICT DO NOTHING;
  END LOOP;
  FOR r IN SELECT value FROM jsonb_array_elements(COALESCE(payload -> 'friends', '[]')) LOOP
    INSERT INTO divitap.friends (id, owner_user_id, friend_user_id, display_name, placeholder_email, created_at)
    SELECT id, owner_user_id, friend_user_id, display_name, placeholder_email, created_at FROM jsonb_populate_record(NULL::divitap.friends, r)
    ON CONFLICT DO NOTHING;
  END LOOP;
  FOR r IN SELECT value FROM jsonb_array_elements(payload -> 'entries') LOOP
    IF r ->> 'entry_kind' NOT IN ('EXPENSE', 'SETTLEMENT') THEN
      RAISE EXCEPTION 'An import adds expenses and settlements only' USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO divitap.ledger_entries (
      id, idempotency_key, entry_kind, group_id, friend_link_id, created_by, counterparty_user_id, amount_minor, currency,
      exchange_rate_micros, base_currency, category, split_type, payers_json, splits_json, description, version, created_at
    )
    SELECT id, idempotency_key, entry_kind, group_id, friend_link_id, created_by, counterparty_user_id, amount_minor, currency,
      exchange_rate_micros, base_currency, category, split_type, payers_json, splits_json, description, version, created_at
    FROM jsonb_populate_record(NULL::divitap.ledger_entries, r)
    ON CONFLICT DO NOTHING;
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END;
$$;

DO $$
DECLARE
  fn TEXT;
BEGIN
  FOREACH fn IN ARRAY ARRAY['divitap.save_my_profile(text, text)', 'divitap.import_batch(jsonb)'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
    END IF;
  END LOOP;
  REVOKE EXECUTE ON FUNCTION divitap.clear_avatar_of_deleted() FROM PUBLIC;
END $$;

COMMENT ON FUNCTION divitap.save_my_profile(TEXT, TEXT) IS 'Saves the caller''s own name and picture, and the name on their group rows.';
COMMENT ON FUNCTION divitap.import_batch(JSONB) IS 'Adds a group, members, friends and entries from a file in one transaction, with the caller''s own rights.';
