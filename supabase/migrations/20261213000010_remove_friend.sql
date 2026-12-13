-- Friends can be removed. The row stays (past ledger entries still point to it); removed_at hides it.
ALTER TABLE divitap.friends ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;
