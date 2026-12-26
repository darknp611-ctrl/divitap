-- Every SECURITY DEFINER function in divitap has pg_temp as the last search_path entry.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'divitap' AND p.prosecdef
      AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) c WHERE c LIKE 'search_path=%pg_temp')
  LOOP
    RAISE EXCEPTION 'divitap.% search_path does not end in pg_temp', r.proname;
  END LOOP;
END $$;
