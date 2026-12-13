-- Shared expenses get an optional spending category (Food, Groceries, ...).
-- Nullable: rows from before stay valid and show as General in the app.
ALTER TABLE divitap.ledger_entries
  ADD COLUMN IF NOT EXISTS category TEXT CHECK (category IS NULL OR char_length(category) <= 40);
