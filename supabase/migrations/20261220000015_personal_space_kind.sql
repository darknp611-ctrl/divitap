-- DRAFT (W2): not applied to any database. Review, then run `supabase db push`.
-- Adds the profile type used by the Personal tab. Debt payments are ordinary income-kind personal entries,
-- so no other table is needed.
ALTER TABLE divitap.personal_spaces
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'standard'
  CHECK (kind IN ('standard', 'debt'));

-- How a debt payment was paid (Cash, Debit, Interac e-Transfer, Other). Null for ordinary entries.
ALTER TABLE divitap.personal_entries
  ADD COLUMN IF NOT EXISTS paid_from TEXT
  CHECK (paid_from IS NULL OR paid_from IN ('Cash', 'Debit', 'Interac e-Transfer', 'Other'));

-- Rollback note: also remove paid_from from divitap.personal_entries.
-- Rollback note: remove the kind column from divitap.personal_spaces (manual, only if needed).
