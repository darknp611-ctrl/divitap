-- A recorded payment can be disputed like an expense, and an edited personal entry reaches the owner's other phones.
-- Additive: no row changes. EDIT still targets expenses only; a payment is corrected by DELETE plus a new SETTLEMENT.
-- Rollback (new migration): restore check_ledger_target() from migration 17 and drop the trigger below.

CREATE OR REPLACE FUNCTION divitap.check_ledger_target()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
DECLARE
  t divitap.ledger_entries;
BEGIN
  IF NEW.target_entry_id IS NULL THEN
    IF NEW.entry_kind IN ('EDIT', 'DELETE', 'DISPUTE_OPEN', 'DISPUTE_RESOLVE', 'COMMENT') THEN
      RAISE EXCEPTION '% needs a target_entry_id', NEW.entry_kind USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  SELECT * INTO t FROM divitap.ledger_entries WHERE id = NEW.target_entry_id;
  IF t.id IS NULL THEN
    RAISE EXCEPTION 'target entry is not usable here' USING ERRCODE = 'check_violation';
  END IF;
  IF t.group_id IS DISTINCT FROM NEW.group_id OR t.friend_link_id IS DISTINCT FROM NEW.friend_link_id THEN
    RAISE EXCEPTION 'target entry is not usable here' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.group_id IS NULL AND NEW.friend_link_id IS NULL AND t.created_by IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'target entry is not usable here' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.entry_kind = 'EDIT' AND t.entry_kind <> 'EXPENSE' THEN
    RAISE EXCEPTION 'EDIT can only target an expense' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.entry_kind IN ('DELETE', 'DISPUTE_OPEN', 'DISPUTE_RESOLVE') AND t.entry_kind NOT IN ('EXPENSE', 'SETTLEMENT') THEN
    RAISE EXCEPTION '% can only target an expense or a settlement', NEW.entry_kind USING ERRCODE = 'check_violation';
  END IF;
  -- A change cannot happen before the thing it changes. Balances ignore such a row, so a phone whose
  -- clock is behind would silently lose the edit.
  IF NEW.created_at <= t.created_at THEN
    NEW.created_at := t.created_at + INTERVAL '1 millisecond';
  END IF;
  RETURN NEW;
END;
$$;

-- Devices download personal entries in the order the server received them, so a change must count as received again.
CREATE OR REPLACE FUNCTION divitap.touch_received_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = divitap, public, pg_temp
AS $$
BEGIN
  NEW.received_at := clock_timestamp();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION divitap.touch_received_at() FROM PUBLIC;

DROP TRIGGER IF EXISTS personal_entries_touch_received ON divitap.personal_entries;
CREATE TRIGGER personal_entries_touch_received
  BEFORE UPDATE ON divitap.personal_entries
  FOR EACH ROW EXECUTE FUNCTION divitap.touch_received_at();
