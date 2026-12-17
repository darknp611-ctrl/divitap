-- Turns the NOT VALID limits from migration 12 into fully validated constraints, so an old row can no longer
-- keep a name or amount the new rules forbid. A violating row would make this migration fail (and roll back);
-- the hosted project was checked first and has none.
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conrelid::regclass AS tbl, conname
    FROM pg_constraint
    WHERE NOT convalidated
      AND connamespace = 'divitap'::regnamespace
      AND conname IN ('ledger_amount_cap', 'ledger_rate_cap', 'ledger_description_len',
                      'groups_name_ok', 'members_name_ok', 'profiles_name_len')
  LOOP
    EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
END $$;
