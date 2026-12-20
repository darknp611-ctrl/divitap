-- W5 hardening: put pg_temp last in the search_path of every SECURITY DEFINER function in divitap,
-- so a caller cannot shadow a table or function with a temp object.
-- Rollback (no data touched): for each function run
--   ALTER FUNCTION divitap.<name>(<args>) SET search_path = divitap, public;
-- or re-run the loop below with that value.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'divitap' AND p.prosecdef
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = divitap, public, pg_temp', r.fn);
  END LOOP;
END $$;
