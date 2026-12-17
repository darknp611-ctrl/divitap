-- Verifies Phase 0 baseline migration applied cleanly
DO $$
DECLARE
  phase_val TEXT;
BEGIN
  SELECT phase INTO phase_val FROM divitap.schema_health WHERE id = 1;
  IF phase_val IS NULL THEN
    RAISE EXCEPTION 'divitap.schema_health row missing';
  END IF;
END $$;
