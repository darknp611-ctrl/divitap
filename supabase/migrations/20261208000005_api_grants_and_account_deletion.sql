-- Phase 5: expose the divitap schema to the Data API and make account deletion remove the login identity.
--
-- 1) The app talks to PostgREST with .schema('divitap'); without these grants every call is "permission denied".
--    Row access is still decided by the RLS policies; the append-only tables stay SELECT + INSERT only.
-- 2) Client idempotency keys are not always UUIDs (capture-route-<id>, csv-import-<row>), so the columns become TEXT.
-- 3) delete_and_anonymize_account now also scrubs the auth identity (email, password, sessions), because the
--    shared ledger keeps FK references to auth.users and cannot lose the row.

ALTER TABLE divitap.ledger_entries ALTER COLUMN idempotency_key TYPE TEXT;
ALTER TABLE divitap.personal_entries ALTER COLUMN idempotency_key TYPE TEXT;

DO $$
DECLARE
  r TEXT;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA divitap TO %I', r);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA divitap TO authenticated;
    REVOKE UPDATE, DELETE ON divitap.ledger_entries FROM authenticated;
    REVOKE UPDATE, DELETE ON divitap.audit_log FROM authenticated;
  END IF;

  -- Shared balance links are read by people who are not signed in.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    GRANT EXECUTE ON FUNCTION divitap.get_readonly_balance_link(TEXT) TO anon;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION divitap.delete_and_anonymize_account(target_uid UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
BEGIN
  IF auth.uid() IS DISTINCT FROM target_uid THEN
    RAISE EXCEPTION 'Only the account owner can delete their account';
  END IF;

  DELETE FROM divitap.user_preferences WHERE owner_user_id = target_uid;
  DELETE FROM divitap.budgets WHERE owner_user_id = target_uid;
  DELETE FROM divitap.merchant_rules WHERE owner_user_id = target_uid;
  DELETE FROM divitap.balance_share_links WHERE owner_user_id = target_uid;
  UPDATE divitap.recurring_expenses SET active = FALSE WHERE created_by = target_uid;
  DELETE FROM divitap.personal_entries WHERE owner_user_id = target_uid;
  DELETE FROM divitap.personal_spaces WHERE owner_user_id = target_uid;
  DELETE FROM divitap.consent_records WHERE user_id = target_uid;

  -- Friend rows are referenced by shared ledger entries, so they are anonymized, not deleted.
  UPDATE divitap.friends
  SET display_name = 'Deleted user',
      placeholder_email = NULL
  WHERE owner_user_id = target_uid;

  UPDATE divitap.profiles
  SET display_name = 'Deleted user',
      deleted_at = NOW()
  WHERE id = target_uid;

  -- Scrub the login identity. The row stays so shared, append-only history keeps its FK targets.
  UPDATE auth.users
  SET email = 'deleted-' || target_uid::text || '@deleted.invalid'
  WHERE id = target_uid;

  -- Hosted Supabase has more identity columns and tables than the plain-Postgres test stub.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'encrypted_password'
  ) THEN
    EXECUTE 'UPDATE auth.users
             SET encrypted_password = NULL,
                 phone = NULL,
                 raw_user_meta_data = ''{}''::jsonb,
                 banned_until = ''infinity''
             WHERE id = $1' USING target_uid;
  END IF;
  IF to_regclass('auth.identities') IS NOT NULL THEN
    EXECUTE 'DELETE FROM auth.identities WHERE user_id = $1' USING target_uid;
  END IF;
  IF to_regclass('auth.sessions') IS NOT NULL THEN
    EXECUTE 'DELETE FROM auth.sessions WHERE user_id = $1' USING target_uid;
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION divitap.delete_and_anonymize_account(UUID) FROM PUBLIC, anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION divitap.delete_and_anonymize_account(UUID) TO authenticated;
  END IF;
END $$;
