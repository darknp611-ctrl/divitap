-- DRAFT (W2): not applied to any database. Review, then run `supabase db push`.
-- Adds the profile type used by the Personal tab. Debt payments are ordinary income-kind personal entries,
-- so no other table is needed.
ALTER TABLE divitap.personal_spaces
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'standard'
  CHECK (kind IN ('standard', 'debt'));

-- Rollback note: remove the kind column from divitap.personal_spaces (manual, only if needed).
