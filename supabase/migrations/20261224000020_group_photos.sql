-- Group photos in a private bucket that only the group's active members can read or change.
-- Additive: no existing row changes. The name of the picture is kept in groups.logo (migration 12).
-- Rollback (new migration): drop the four group_photos_* policies and the function; empty and remove the bucket through the Storage API.

-- <group id>/g<0-9>.jpg: ten names, so ten files per group at most. CASE keeps the cast away from any other name.
CREATE OR REPLACE FUNCTION divitap.can_use_group_photo(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = divitap, public, pg_temp
AS $$
  SELECT CASE
    WHEN p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g[0-9]\.jpg$'
      THEN divitap.is_group_member(split_part(p_name, '/', 1)::uuid, auth.uid())
    ELSE FALSE
  END;
$$;
COMMENT ON FUNCTION divitap.can_use_group_photo(TEXT) IS 'Whether the caller is an active member of the group a photo file belongs to.';

DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION divitap.can_use_group_photo(TEXT) FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION divitap.can_use_group_photo(TEXT) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION divitap.can_use_group_photo(TEXT) TO authenticated;
  END IF;
END $$;

-- Plain Postgres has no storage schema.
DO $$
DECLARE
  ok CONSTANT TEXT := $p$bucket_id = 'group-photos' AND divitap.can_use_group_photo(name)$p$;
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('group-photos', 'group-photos', FALSE, 524288, ARRAY['image/jpeg'])
  ON CONFLICT (id) DO UPDATE
    SET public = FALSE, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

  DROP POLICY IF EXISTS group_photos_select ON storage.objects;
  DROP POLICY IF EXISTS group_photos_insert ON storage.objects;
  DROP POLICY IF EXISTS group_photos_update ON storage.objects;
  DROP POLICY IF EXISTS group_photos_delete ON storage.objects;
  EXECUTE format('CREATE POLICY group_photos_select ON storage.objects FOR SELECT TO authenticated USING (%s)', ok);
  EXECUTE format('CREATE POLICY group_photos_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (%s)', ok);
  EXECUTE format('CREATE POLICY group_photos_update ON storage.objects FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)', ok, ok);
  EXECUTE format('CREATE POLICY group_photos_delete ON storage.objects FOR DELETE TO authenticated USING (%s)', ok);
END $$;
