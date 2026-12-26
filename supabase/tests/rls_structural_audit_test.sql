-- Structural RLS audit: guards every current and future table and function in the divitap schema.
-- A new table without RLS, a new SECURITY DEFINER function without a fixed search_path, or a new
-- grant to anon fails here. Runs in a rolled-back transaction.
BEGIN;

DO $$
DECLARE r RECORD;
BEGIN
  -- 1. Every table has RLS enabled and forced (the owner is bound too). schema_health is exempt: no client grant, no data.
  FOR r IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'divitap' AND c.relkind IN ('r', 'p') AND NOT (c.relrowsecurity AND (c.relforcerowsecurity OR c.relname = 'schema_health'))
  LOOP
    RAISE EXCEPTION 'RLS not enabled and forced on divitap.%', r.relname;
  END LOOP;

  -- 2. Signed-out callers (anon) and PUBLIC hold no table privilege at all.
  FOR r IN
    SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants
    WHERE table_schema = 'divitap' AND grantee IN ('anon', 'PUBLIC')
  LOOP
    RAISE EXCEPTION 'anon/PUBLIC has % on divitap.%', r.privilege_type, r.table_name;
  END LOOP;

  -- 3. A table with RLS but no policy is deny-all and must not be granted to a client role either.
  FOR r IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'divitap' AND c.relkind = 'r'
      AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid)
      AND EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                  WHERE g.table_schema = 'divitap' AND g.table_name = c.relname AND g.grantee = 'authenticated')
  LOOP
    RAISE EXCEPTION 'divitap.% has no policy but is granted to authenticated', r.relname;
  END LOOP;

  -- 4. Every function pins its search_path.
  FOR r IN
    SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'divitap'
      AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) c WHERE c LIKE 'search_path=%')
  LOOP
    RAISE EXCEPTION 'function divitap.% has no fixed search_path', r.proname;
  END LOOP;

  -- 5. anon may execute only the share-link reader and pure, non-definer helpers. No client may call a trigger function.
  FOR r IN
    SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'divitap'
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
      AND p.proname NOT IN ('get_readonly_balance_link', 'invite_token_hash', 'normalize_invite_target', 'safe_label')
  LOOP
    RAISE EXCEPTION 'anon can execute divitap.%', r.proname;
  END LOOP;

  -- 6. A client may hold DELETE only where a policy allows some deletes.
  FOR r IN
    SELECT g.table_name FROM information_schema.role_table_grants g
    WHERE g.table_schema = 'divitap' AND g.grantee = 'authenticated' AND g.privilege_type = 'DELETE'
      AND NOT EXISTS (SELECT 1 FROM pg_policies p
                      WHERE p.schemaname = 'divitap' AND p.tablename = g.table_name AND p.cmd IN ('ALL', 'DELETE'))
  LOOP
    RAISE EXCEPTION 'divitap.% grants DELETE without a DELETE policy', r.table_name;
  END LOOP;

  -- 7. Every foreign key has an index that starts with its column.
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, a.attname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.connamespace = 'divitap'::regnamespace
      AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])
  LOOP
    RAISE EXCEPTION 'foreign key %.% has no index', r.tbl, r.attname;
  END LOOP;

  -- 8. Behaviour check: anon is refused on every table.
  SET LOCAL ROLE anon;
  FOR r IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'divitap' AND c.relkind = 'r'
  LOOP
    BEGIN
      EXECUTE format('SELECT 1 FROM divitap.%I LIMIT 1', r.relname);
      RAISE EXCEPTION 'anon could read divitap.%', r.relname;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  RESET ROLE;
END $$;

ROLLBACK;
