-- Personal entries can be earnings, and the app can keep an opt-in private copy on the server.
-- Additive: no existing row changes meaning. The owner-only policies from migrations 2 and 6 already apply.
-- Rollback (new migration): drop delete_my_personal_data(), then the kind and received_at columns.

ALTER TABLE divitap.personal_entries ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE divitap.personal_entries ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'expense';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'personal_entries_kind_check') THEN
    ALTER TABLE divitap.personal_entries ADD CONSTRAINT personal_entries_kind_check CHECK (kind IN ('expense', 'income'));
  END IF;
END $$;

-- The owner's other devices download in the order the server received rows, not by a phone's clock.
ALTER TABLE divitap.personal_entries ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE divitap.personal_entries ALTER COLUMN received_at SET DEFAULT clock_timestamp();
ALTER TABLE divitap.personal_spaces ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE divitap.personal_spaces ALTER COLUMN received_at SET DEFAULT clock_timestamp();
CREATE INDEX IF NOT EXISTS idx_personal_entries_owner_received ON divitap.personal_entries (owner_user_id, received_at, id);

-- Turning sync off removes the server copy. It runs as the caller, so row-level security still limits it to their rows.
CREATE OR REPLACE FUNCTION divitap.delete_my_personal_data()
RETURNS VOID
LANGUAGE sql
SECURITY INVOKER
SET search_path = divitap, public, pg_temp
AS $$
  DELETE FROM divitap.personal_spaces WHERE owner_user_id = auth.uid(); -- entries and budgets go with their space
$$;

DO $$
BEGIN
  REVOKE EXECUTE ON FUNCTION divitap.delete_my_personal_data() FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION divitap.delete_my_personal_data() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION divitap.delete_my_personal_data() TO authenticated;
  END IF;
END $$;

COMMENT ON COLUMN divitap.personal_entries.kind IS 'expense or income. Never part of a group balance.';
COMMENT ON TABLE divitap.personal_spaces IS 'Private spending profiles. Uploaded only when the owner turns on personal sync.';
COMMENT ON TABLE divitap.personal_entries IS 'Private expenses and earnings. Uploaded only when the owner turns on personal sync.';
COMMENT ON FUNCTION divitap.delete_my_personal_data() IS 'Removes the caller''s personal profiles and entries from the server.';
