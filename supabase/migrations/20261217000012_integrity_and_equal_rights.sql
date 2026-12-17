-- Hardening pass (2026-12-17), found by reading every migration and sync design.
--   1. Server-owned time: other members pull on received_at, which a phone cannot set. (A phone that was
--      offline uploaded rows with an old created_at, and members who had already pulled past that time
--      never got them.)
--   2. Idempotency keys are unique per author, not global. (Anyone could pre-claim another user's key,
--      so the victim's upload counted as a duplicate and was dropped.)
--   3. A client can no longer name another account as a friend or counterparty. (It made a debt appear on
--      someone who never agreed to it.)
--   4. EDIT rows are checked like EXPENSE rows; a missing paidMinor/shareMinor no longer slips through as
--      NULL; edits, deletes, disputes and comments must point at an expense in the same group or friend link.
--   5. Equal rights in a group: no leader. Any member renames the group, sets its logo, adds placeholders.
--      A member can be removed (or leave) only when their balance is settled in every currency, and
--      comes back only through a new invitation.
--   6. Size limits, name hygiene, invitation block list, share-link expiry, TRUNCATE on the append-only
--      tables, and a table (schema_health) that was open to the Data API without RLS.

-- ---------------------------------------------------------------------------------------------------
-- 0. Small helpers
-- ---------------------------------------------------------------------------------------------------
-- Text shown to someone else before they accept an invitation: no links, no control characters, short.
CREATE OR REPLACE FUNCTION divitap.safe_label(p TEXT, max_len INT DEFAULT 60)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT left(
    btrim(
      regexp_replace(
        regexp_replace(
          regexp_replace(COALESCE(p, ''), '[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]', '', 'g'),
          '(https?://|www\.|\S+\.[A-Za-z]{2,}(/\S*)?)\S*', '', 'gi'),
        '[[:cntrl:]]', '', 'g')),
    max_len
  );
$$;

-- A caller who is signed in can only ask about themselves (the function is reachable as an RPC).
CREATE OR REPLACE FUNCTION divitap.is_group_member(target_group_id UUID, target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  SELECT (auth.uid() IS NULL OR target_user_id = auth.uid())
    AND EXISTS (
      SELECT 1 FROM divitap.group_members gm
      WHERE gm.group_id = target_group_id AND gm.user_id = target_user_id AND gm.left_at IS NULL
    );
$$;

CREATE OR REPLACE FUNCTION divitap.group_is_empty(gid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM divitap.group_members WHERE group_id = gid);
$$;

CREATE OR REPLACE FUNCTION divitap.assert_group_has_room(gid UUID, max_members INT DEFAULT 50)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
BEGIN
  -- One writer at a time per group: two parallel joins cannot both see room for the last seat.
  PERFORM pg_advisory_xact_lock(hashtext(gid::text));
  IF (SELECT COUNT(*) FROM divitap.group_members WHERE group_id = gid AND left_at IS NULL) >= max_members THEN
    RAISE EXCEPTION 'A group can have at most % members', max_members USING ERRCODE = 'check_violation';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 1. Server-owned time
-- ---------------------------------------------------------------------------------------------------
-- A constant default adds the column without rewriting the table (and the ledger cannot be UPDATEd to
-- backfill); existing rows all get the migration time, ordered by id. New rows get the trigger's value.
ALTER TABLE divitap.ledger_entries
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE divitap.ledger_entries ALTER COLUMN received_at SET DEFAULT clock_timestamp();

CREATE OR REPLACE FUNCTION divitap.stamp_server_time()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'ledger_entries' THEN
    NEW.received_at := clock_timestamp();
  ELSE
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_stamp ON divitap.ledger_entries;
CREATE TRIGGER trg_ledger_stamp BEFORE INSERT ON divitap.ledger_entries
FOR EACH ROW EXECUTE FUNCTION divitap.stamp_server_time();
DROP TRIGGER IF EXISTS trg_groups_stamp ON divitap.groups;
CREATE TRIGGER trg_groups_stamp BEFORE INSERT ON divitap.groups
FOR EACH ROW EXECUTE FUNCTION divitap.stamp_server_time();
DROP TRIGGER IF EXISTS trg_group_members_stamp ON divitap.group_members;
CREATE TRIGGER trg_group_members_stamp BEFORE INSERT ON divitap.group_members
FOR EACH ROW EXECUTE FUNCTION divitap.stamp_server_time();
DROP TRIGGER IF EXISTS trg_friends_stamp ON divitap.friends;
CREATE TRIGGER trg_friends_stamp BEFORE INSERT ON divitap.friends
FOR EACH ROW EXECUTE FUNCTION divitap.stamp_server_time();

CREATE OR REPLACE FUNCTION divitap.bump_version()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_ledger_received ON divitap.ledger_entries (received_at, id);
CREATE INDEX IF NOT EXISTS idx_groups_updated ON divitap.groups (updated_at, id);
CREATE INDEX IF NOT EXISTS idx_group_members_updated ON divitap.group_members (updated_at, id);
CREATE INDEX IF NOT EXISTS idx_friends_updated ON divitap.friends (updated_at, id);

-- ---------------------------------------------------------------------------------------------------
-- 2. Idempotency keys are per author
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE divitap.ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_idempotency_key_key;
ALTER TABLE divitap.personal_entries DROP CONSTRAINT IF EXISTS personal_entries_idempotency_key_key;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ledger_entries_author_key_uq') THEN
    ALTER TABLE divitap.ledger_entries
      ADD CONSTRAINT ledger_entries_author_key_uq UNIQUE (created_by, idempotency_key);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'personal_entries_owner_key_uq') THEN
    ALTER TABLE divitap.personal_entries
      ADD CONSTRAINT personal_entries_owner_key_uq UNIQUE (owner_user_id, idempotency_key);
  END IF;
END $$;

-- ---------------------------------------------------------------------------------------------------
-- 3. Nobody names another account as a friend or counterparty
-- ---------------------------------------------------------------------------------------------------
-- friend_user_id is set only by a server function (a friend-claim flow, not built yet).
DROP POLICY IF EXISTS friends_insert ON divitap.friends;
CREATE POLICY friends_insert ON divitap.friends
  FOR INSERT WITH CHECK (owner_user_id = (SELECT auth.uid()) AND friend_user_id IS NULL);

CREATE OR REPLACE FUNCTION divitap.guard_identity_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    -- One branch per table: plpgsql resolves NEW.<column> when it runs, so a column the table lacks fails.
    IF TG_TABLE_NAME = 'groups' THEN
      IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
        RAISE EXCEPTION 'id and created_by of a group cannot be changed' USING ERRCODE = 'insufficient_privilege';
      END IF;
    ELSIF TG_TABLE_NAME = 'friends' THEN
      IF NEW.id IS DISTINCT FROM OLD.id
         OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
         OR NEW.friend_user_id IS DISTINCT FROM OLD.friend_user_id THEN
        RAISE EXCEPTION 'owner_user_id and friend_user_id of a friend cannot be changed directly' USING ERRCODE = 'insufficient_privilege';
      END IF;
    ELSIF TG_TABLE_NAME = 'recurring_expenses' THEN
      IF NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.group_id IS DISTINCT FROM OLD.group_id THEN
        RAISE EXCEPTION 'created_by and group_id of a recurring expense cannot be changed' USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_groups_identity ON divitap.groups;
CREATE TRIGGER trg_groups_identity BEFORE UPDATE ON divitap.groups
FOR EACH ROW EXECUTE FUNCTION divitap.guard_identity_columns();
DROP TRIGGER IF EXISTS trg_friends_identity ON divitap.friends;
CREATE TRIGGER trg_friends_identity BEFORE UPDATE ON divitap.friends
FOR EACH ROW EXECUTE FUNCTION divitap.guard_identity_columns();
DROP TRIGGER IF EXISTS trg_recurring_identity ON divitap.recurring_expenses;
CREATE TRIGGER trg_recurring_identity BEFORE UPDATE ON divitap.recurring_expenses
FOR EACH ROW EXECUTE FUNCTION divitap.guard_identity_columns();

DROP POLICY IF EXISTS recurring_update ON divitap.recurring_expenses;
CREATE POLICY recurring_update ON divitap.recurring_expenses
  FOR UPDATE
  USING (created_by = (SELECT auth.uid()) OR (group_id IS NOT NULL AND divitap.is_group_member(group_id, (SELECT auth.uid()))))
  WITH CHECK (created_by = (SELECT auth.uid()) OR (group_id IS NOT NULL AND divitap.is_group_member(group_id, (SELECT auth.uid()))));

-- counterparty_user_id is only for a friend link, and only the other person on that link.
DROP POLICY IF EXISTS ledger_insert ON divitap.ledger_entries;
CREATE POLICY ledger_insert ON divitap.ledger_entries
  FOR INSERT WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (group_id IS NULL OR divitap.is_group_member(group_id, (SELECT auth.uid())))
    AND (
      friend_link_id IS NULL
      OR EXISTS (
        SELECT 1 FROM divitap.friends f
        WHERE f.id = friend_link_id AND (f.owner_user_id = (SELECT auth.uid()) OR f.friend_user_id = (SELECT auth.uid()))
      )
    )
    AND (
      counterparty_user_id IS NULL
      OR (
        friend_link_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM divitap.friends f
          WHERE f.id = friend_link_id
            AND ((f.owner_user_id = (SELECT auth.uid()) AND f.friend_user_id = counterparty_user_id)
              OR (f.friend_user_id = (SELECT auth.uid()) AND f.owner_user_id = counterparty_user_id))
        )
      )
    )
  );

-- ---------------------------------------------------------------------------------------------------
-- 4. Ledger integrity
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION divitap.check_ledger_amounts()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  item JSONB;
  paid_sum NUMERIC := 0;
  split_sum NUMERIC := 0;
BEGIN
  -- Same lock as removing a member: an expense cannot slip in between "is settled?" and "left".
  IF NEW.group_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.group_id::text));
  END IF;
  IF jsonb_typeof(NEW.payers_json) IS DISTINCT FROM 'array' OR jsonb_typeof(NEW.splits_json) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'payers_json and splits_json must be arrays' USING ERRCODE = 'check_violation';
  END IF;
  IF jsonb_array_length(NEW.payers_json) > 100 OR jsonb_array_length(NEW.splits_json) > 100 THEN
    RAISE EXCEPTION 'At most 100 payers and 100 splits per entry' USING ERRCODE = 'check_violation';
  END IF;
  IF octet_length(NEW.payers_json::text) > 20000 OR octet_length(NEW.splits_json::text) > 20000 THEN
    RAISE EXCEPTION 'payers_json and splits_json are limited to 20000 bytes each' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.entry_kind NOT IN ('EXPENSE', 'EDIT', 'SETTLEMENT') THEN
    RETURN NEW;
  END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(NEW.payers_json) LOOP
    -- IS DISTINCT FROM: a missing key is NULL, and NULL <> 'number' would silently pass.
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item->'participantId') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item->'paidMinor') IS DISTINCT FROM 'number'
       OR (item->>'paidMinor')::numeric < 0
       OR (item->>'paidMinor')::numeric <> trunc((item->>'paidMinor')::numeric) THEN
      RAISE EXCEPTION 'each payer needs a participantId and a non-negative whole paidMinor' USING ERRCODE = 'check_violation';
    END IF;
    paid_sum := paid_sum + (item->>'paidMinor')::numeric;
  END LOOP;
  FOR item IN SELECT * FROM jsonb_array_elements(NEW.splits_json) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item->'participantId') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item->'shareMinor') IS DISTINCT FROM 'number'
       OR (item->>'shareMinor')::numeric < 0
       OR (item->>'shareMinor')::numeric <> trunc((item->>'shareMinor')::numeric) THEN
      RAISE EXCEPTION 'each split needs a participantId and a non-negative whole shareMinor' USING ERRCODE = 'check_violation';
    END IF;
    split_sum := split_sum + (item->>'shareMinor')::numeric;
  END LOOP;
  IF paid_sum IS DISTINCT FROM NEW.amount_minor::numeric OR split_sum IS DISTINCT FROM NEW.amount_minor::numeric THEN
    RAISE EXCEPTION 'payers (%) and splits (%) must each add up to amount_minor (%)',
      paid_sum, split_sum, NEW.amount_minor USING ERRCODE = 'check_violation';
  END IF;
  -- In a group, only active members (by member row id or account id) can pay or owe.
  IF NEW.group_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.payers_json || NEW.splits_json) e
    WHERE NOT EXISTS (
      SELECT 1 FROM divitap.group_members m
      WHERE m.group_id = NEW.group_id AND m.left_at IS NULL
        AND lower(e->>'participantId') IN (m.id::text, lower(m.user_id::text))
    )
  ) THEN
    RAISE EXCEPTION 'every payer and split must be an active member of the group' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- Edits, deletes, disputes and comments must point at an expense in the same group or friend link.
CREATE OR REPLACE FUNCTION divitap.check_ledger_target()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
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
  IF NEW.entry_kind IN ('EDIT', 'DELETE', 'DISPUTE_OPEN', 'DISPUTE_RESOLVE') AND t.entry_kind <> 'EXPENSE' THEN
    RAISE EXCEPTION '% can only target an expense', NEW.entry_kind USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_target ON divitap.ledger_entries;
CREATE TRIGGER trg_ledger_target BEFORE INSERT ON divitap.ledger_entries
FOR EACH ROW EXECUTE FUNCTION divitap.check_ledger_target();

-- Append-only also means no TRUNCATE.
DROP TRIGGER IF EXISTS trg_ledger_no_truncate ON divitap.ledger_entries;
CREATE TRIGGER trg_ledger_no_truncate BEFORE TRUNCATE ON divitap.ledger_entries
FOR EACH STATEMENT EXECUTE FUNCTION divitap.forbid_ledger_mutation();
DROP TRIGGER IF EXISTS trg_audit_no_truncate ON divitap.audit_log;
CREATE TRIGGER trg_audit_no_truncate BEFORE TRUNCATE ON divitap.audit_log
FOR EACH STATEMENT EXECUTE FUNCTION divitap.forbid_ledger_mutation();

-- Size and shape limits. NOT VALID: they apply to every new row, and old rows are left alone.
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('ledger_entries', 'ledger_amount_cap', 'amount_minor <= 10000000000000'),
    ('ledger_entries', 'ledger_rate_cap', 'exchange_rate_micros <= 1000000000000'),
    ('ledger_entries', 'ledger_description_len', 'char_length(description) <= 500'),
    ('groups', 'groups_name_ok', 'char_length(name) BETWEEN 1 AND 80 AND name !~* ''(https?://|www\.)'''),
    ('group_members', 'members_name_ok', '(display_name IS NULL OR (char_length(display_name) <= 80 AND display_name !~* ''(https?://|www\.)'')) AND (placeholder_name IS NULL OR char_length(placeholder_name) <= 80)'),
    ('profiles', 'profiles_name_len', 'char_length(display_name) <= 80')
  ) AS t(tbl, cname, expr) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c.cname AND conrelid = ('divitap.' || c.tbl)::regclass
    ) THEN
      EXECUTE format('ALTER TABLE divitap.%I ADD CONSTRAINT %I CHECK (%s) NOT VALID', c.tbl, c.cname, c.expr);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------------------
-- 5. Equal rights in a group
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE divitap.groups ADD COLUMN IF NOT EXISTS logo TEXT CHECK (logo IS NULL OR char_length(logo) <= 200);
COMMENT ON COLUMN divitap.group_members.role IS 'Display only. Every active member has the same rights.';

-- The creator's name on the group row gives no rights. They can read the group only until its first
-- member row exists (the group is uploaded before its members).
DROP POLICY IF EXISTS groups_select ON divitap.groups;
CREATE POLICY groups_select ON divitap.groups
  FOR SELECT USING (
    divitap.is_group_member(id, (SELECT auth.uid()))
    OR (created_by = (SELECT auth.uid()) AND divitap.group_is_empty(id))
  );

DROP POLICY IF EXISTS groups_update ON divitap.groups;
CREATE POLICY groups_update ON divitap.groups
  FOR UPDATE
  USING (divitap.is_group_member(id, (SELECT auth.uid())))
  WITH CHECK (divitap.is_group_member(id, (SELECT auth.uid())));

-- Adding people: a placeholder (name only) by any active member; the creator's own first row. A real person
-- joins only through an accepted invitation.
DROP POLICY IF EXISTS group_members_insert ON divitap.group_members;
CREATE POLICY group_members_insert ON divitap.group_members
  FOR INSERT WITH CHECK (
    (user_id IS NULL AND (
      divitap.is_group_member(group_id, (SELECT auth.uid()))
      OR (divitap.group_is_empty(group_id)
          AND EXISTS (SELECT 1 FROM divitap.groups g WHERE g.id = group_id AND g.created_by = (SELECT auth.uid())))
    ))
    OR (user_id = (SELECT auth.uid())
        AND EXISTS (SELECT 1 FROM divitap.groups g WHERE g.id = group_id AND g.created_by = (SELECT auth.uid())))
  );

-- Any active member may update a row of their group; the trigger below decides which columns.
-- The WITH CHECK also admits a row that has just been marked as left (the member is no longer active).
DROP POLICY IF EXISTS group_members_update ON divitap.group_members;
CREATE POLICY group_members_update ON divitap.group_members
  FOR UPDATE
  USING (divitap.is_group_member(group_id, (SELECT auth.uid())))
  WITH CHECK (divitap.is_group_member(group_id, (SELECT auth.uid())) OR left_at IS NOT NULL);

-- Is this member's balance zero in every currency? Mirrors packages/core/src/ledger.ts: the effective
-- version of an expense is its last accepted EDIT, a DELETE removes it, settlements always count.
-- Participant ids in a split can be the member row id or the account id.
CREATE OR REPLACE FUNCTION divitap.member_is_settled(p_member_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
-- VOLATILE on purpose: after taking the group lock it must see rows committed while it waited.
SECURITY DEFINER
SET search_path = divitap, public
AS $$
DECLARE
  g UUID;
  u UUID;
BEGIN
  SELECT group_id, user_id INTO g, u FROM divitap.group_members WHERE id = p_member_id;
  IF g IS NULL THEN
    RETURN FALSE;
  END IF;
  IF auth.uid() IS NOT NULL AND NOT divitap.is_group_member(g, auth.uid()) THEN
    RETURN FALSE;
  END IF;

  RETURN NOT EXISTS (
    WITH roots AS (
      SELECT * FROM divitap.ledger_entries WHERE group_id = g AND entry_kind = 'EXPENSE'
    ),
    edits AS (
      SELECT ed.*,
             GREATEST(r.version, COALESCE(MAX(ed.version) OVER (
               PARTITION BY ed.target_entry_id ORDER BY ed.created_at, ed.id
               ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)) AS floor_version
      FROM divitap.ledger_entries ed
      JOIN roots r ON r.id = ed.target_entry_id
      WHERE ed.group_id = g AND ed.entry_kind = 'EDIT' AND ed.created_at >= r.created_at
    ),
    last_edit AS (
      SELECT DISTINCT ON (target_entry_id) * FROM edits
      WHERE version >= floor_version
      ORDER BY target_entry_id, created_at DESC, id DESC
    ),
    effective AS (
      SELECT COALESCE(le.currency, r.currency) AS currency,
             COALESCE(le.payers_json, r.payers_json) AS payers_json,
             COALESCE(le.splits_json, r.splits_json) AS splits_json
      FROM roots r
      LEFT JOIN last_edit le ON le.target_entry_id = r.id
      WHERE NOT EXISTS (
        SELECT 1 FROM divitap.ledger_entries d
        WHERE d.group_id = g AND d.entry_kind = 'DELETE' AND d.target_entry_id = r.id AND d.created_at >= r.created_at
      )
      UNION ALL
      SELECT s.currency, s.payers_json, s.splits_json
      FROM divitap.ledger_entries s WHERE s.group_id = g AND s.entry_kind = 'SETTLEMENT'
    ),
    flows AS (
      SELECT upper(e.currency) AS currency, lower(p->>'participantId') AS pid, (p->>'paidMinor')::numeric AS amt
      FROM effective e, jsonb_array_elements(e.payers_json) p
      UNION ALL
      SELECT upper(e.currency), lower(s->>'participantId'), -(s->>'shareMinor')::numeric
      FROM effective e, jsonb_array_elements(e.splits_json) s
    )
    SELECT 1 FROM flows
    WHERE pid IN (p_member_id::text, lower(u::text))
    GROUP BY currency
    HAVING SUM(amt) <> 0
  );
END;
$$;

-- Which columns of a member row a client may change.
CREATE OR REPLACE FUNCTION divitap.guard_member_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.group_id IS DISTINCT FROM OLD.group_id
       OR NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'user_id, group_id and role of a member cannot be changed directly'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- The name of a real person is theirs to change. A placeholder's name is the group's.
    IF OLD.user_id IS NOT NULL AND OLD.user_id IS DISTINCT FROM auth.uid()
       AND (NEW.display_name IS DISTINCT FROM OLD.display_name
            OR NEW.placeholder_name IS DISTINCT FROM OLD.placeholder_name) THEN
      RAISE EXCEPTION 'Only a person can change their own name' USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- Back into a group only through a new invitation.
    IF OLD.left_at IS NOT NULL AND NEW.left_at IS NULL THEN
      RAISE EXCEPTION 'Rejoin a group through a new invitation' USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- Out of a group only when everything is settled.
    IF OLD.left_at IS NULL AND NEW.left_at IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtext(OLD.group_id::text));
    END IF;
    IF OLD.left_at IS NULL AND NEW.left_at IS NOT NULL AND NOT divitap.member_is_settled(OLD.id) THEN
      RAISE EXCEPTION 'Settle up before removing this member' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION divitap.check_group_room()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
BEGIN
  PERFORM divitap.assert_group_has_room(NEW.group_id);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_group_members_room ON divitap.group_members;
CREATE TRIGGER trg_group_members_room BEFORE INSERT ON divitap.group_members
FOR EACH ROW EXECUTE FUNCTION divitap.check_group_room();

-- Coming back: the old member row is reopened, so past splits still point at the same person.
CREATE OR REPLACE FUNCTION divitap.join_from_invite(inv divitap.group_invites)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
DECLARE
  uid UUID := auth.uid();
  name TEXT := divitap.account_display_name(uid);
BEGIN
  IF divitap.is_group_member(inv.group_id, uid) THEN
    RAISE EXCEPTION 'Already a member of this group' USING ERRCODE = 'unique_violation';
  END IF;

  -- Rejoining takes a seat again, so check room first. A placeholder claim adds nobody, and a brand-new row
  -- is checked by the insert trigger.
  IF EXISTS (SELECT 1 FROM divitap.group_members WHERE group_id = inv.group_id AND user_id = uid AND left_at IS NOT NULL) THEN
    PERFORM divitap.assert_group_has_room(inv.group_id);
    UPDATE divitap.group_members
    SET left_at = NULL, display_name = COALESCE(name, display_name)
    WHERE group_id = inv.group_id AND user_id = uid AND left_at IS NOT NULL;
    RETURN inv.group_id;
  END IF;

  IF inv.member_id IS NOT NULL THEN
    UPDATE divitap.group_members
    SET user_id = uid, display_name = COALESCE(name, display_name, placeholder_name)
    WHERE id = inv.member_id AND group_id = inv.group_id AND user_id IS NULL;
    IF FOUND THEN
      RETURN inv.group_id;
    END IF;
  END IF;
  INSERT INTO divitap.group_members (id, group_id, user_id, role, display_name)
  VALUES (gen_random_uuid(), inv.group_id, uid, 'member', name);
  RETURN inv.group_id;
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 6. Names, invitations, share links, one table without RLS
-- ---------------------------------------------------------------------------------------------------
-- No email prefix as a display name: group members would see part of someone's address.
CREATE OR REPLACE FUNCTION divitap.account_display_name(p_uid UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  SELECT COALESCE(
    (SELECT NULLIF(divitap.safe_label(p.display_name, 80), '') FROM divitap.profiles p WHERE p.id = p_uid AND p.deleted_at IS NULL),
    (SELECT NULLIF(divitap.safe_label(u.raw_user_meta_data ->> 'full_name', 80), '') FROM auth.users u WHERE u.id = p_uid),
    'Member'
  );
$$;

CREATE OR REPLACE FUNCTION divitap.create_profile_for_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
BEGIN
  INSERT INTO divitap.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NULLIF(divitap.safe_label(NEW.raw_user_meta_data ->> 'full_name', 80), ''), 'Member'))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- People you never want invitations from.
CREATE TABLE IF NOT EXISTS divitap.blocked_inviters (
  blocker_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id)
);
ALTER TABLE divitap.blocked_inviters ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.blocked_inviters FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS blocked_inviters_owner ON divitap.blocked_inviters;
CREATE POLICY blocked_inviters_owner ON divitap.blocked_inviters
  USING (blocker_id = (SELECT auth.uid()))
  WITH CHECK (blocker_id = (SELECT auth.uid()));

-- Group and inviter names are written by someone else: shown cleaned and short, hidden if blocked.
CREATE OR REPLACE FUNCTION divitap.my_invitations()
RETURNS TABLE (invite_id UUID, group_name TEXT, inviter_name TEXT, expires_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  SELECT i.id,
         divitap.safe_label(g.name),
         COALESCE(NULLIF(divitap.safe_label(COALESCE(p.display_name, iu.raw_user_meta_data->>'full_name')), ''), 'Someone'),
         i.expires_at
  FROM divitap.group_invites i
  JOIN divitap.groups g ON g.id = i.group_id
  LEFT JOIN divitap.profiles p ON p.id = i.invited_by
  LEFT JOIN auth.users iu ON iu.id = i.invited_by
  JOIN auth.users u ON u.id = auth.uid()
  WHERE i.expires_at > NOW()
    AND NOT EXISTS (SELECT 1 FROM divitap.blocked_inviters b WHERE b.blocker_id = u.id AND b.blocked_id = i.invited_by)
    AND (
      (i.channel = 'email' AND u.email_confirmed_at IS NOT NULL AND i.target = lower(u.email))
      OR (i.channel = 'phone' AND u.phone_confirmed_at IS NOT NULL
          AND i.target = regexp_replace(COALESCE(u.phone, ''), '\D', '', 'g'))
    )
  ORDER BY i.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION divitap.preview_invite_link(p_token TEXT)
RETURNS TABLE (group_name TEXT, inviter_name TEXT, expires_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  SELECT divitap.safe_label(g.name),
         COALESCE(NULLIF(divitap.safe_label(COALESCE(p.display_name, iu.raw_user_meta_data->>'full_name')), ''), 'Someone'),
         i.expires_at
  FROM divitap.group_invites i
  JOIN divitap.groups g ON g.id = i.group_id
  LEFT JOIN divitap.profiles p ON p.id = i.invited_by
  LEFT JOIN auth.users iu ON iu.id = i.invited_by
  WHERE auth.uid() IS NOT NULL
    AND i.channel = 'link'
    AND i.token_hash = divitap.invite_token_hash(p_token)
    AND i.expires_at > NOW()
    AND NOT EXISTS (SELECT 1 FROM divitap.blocked_inviters b WHERE b.blocker_id = auth.uid() AND b.blocked_id = i.invited_by);
$$;

-- Blocks the sender of one of my invitations and removes everything they sent me.
CREATE OR REPLACE FUNCTION divitap.block_inviter(p_invite_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
DECLARE
  sender UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT i.invited_by INTO sender
  FROM divitap.group_invites i
  WHERE i.id = p_invite_id AND i.id IN (SELECT invite_id FROM divitap.my_invitations());
  IF sender IS NULL THEN
    RAISE EXCEPTION 'This invitation is not valid any more' USING ERRCODE = 'no_data_found';
  END IF;
  -- Delete first: once the block exists, my_invitations() no longer lists these invites.
  DELETE FROM divitap.group_invites i
  WHERE i.invited_by = sender AND i.id IN (SELECT invite_id FROM divitap.my_invitations());
  INSERT INTO divitap.blocked_inviters (blocker_id, blocked_id) VALUES (auth.uid(), sender)
  ON CONFLICT DO NOTHING;
END;
$$;

-- A blocked sender's link no longer works for the person who blocked them (same error as an expired link).
CREATE OR REPLACE FUNCTION divitap.accept_group_invite(p_token TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
DECLARE
  inv divitap.group_invites;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to accept an invitation' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM divitap.group_invites i
  WHERE i.channel = 'link' AND i.token_hash = divitap.invite_token_hash(p_token) AND i.expires_at > NOW()
    AND NOT EXISTS (SELECT 1 FROM divitap.blocked_inviters b WHERE b.blocker_id = auth.uid() AND b.blocked_id = i.invited_by)
  RETURNING i.* INTO inv;
  IF inv.id IS NULL THEN
    RAISE EXCEPTION 'This invitation is not valid any more' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN divitap.join_from_invite(inv);
END;
$$;

-- A share link always expires (default 30 days, at most 90), and its snapshot stays small.
CREATE OR REPLACE FUNCTION divitap.limit_share_link()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.expires_at IS NULL THEN
    NEW.expires_at := clock_timestamp() + INTERVAL '30 days';
  ELSIF NEW.expires_at > clock_timestamp() + INTERVAL '90 days' THEN
    NEW.expires_at := clock_timestamp() + INTERVAL '90 days';
  END IF;
  IF octet_length(NEW.summary_json::text) > 50000 THEN
    RAISE EXCEPTION 'The balance summary is too large' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_share_link_limits ON divitap.balance_share_links;
CREATE TRIGGER trg_share_link_limits BEFORE INSERT ON divitap.balance_share_links
FOR EACH ROW EXECUTE FUNCTION divitap.limit_share_link();

-- Phase-0 table: it had no RLS and the Data API grant gave every signed-in user write access.
ALTER TABLE divitap.schema_health ENABLE ROW LEVEL SECURITY;

-- Account deletion: same as 20261212000007 plus the block list.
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

  PERFORM divitap.delete_invites_for_account(target_uid);

  -- A deleted account leaves every group (even with a balance; deletion is a legal right) and frees its seat.
  UPDATE divitap.group_members
  SET left_at = COALESCE(left_at, NOW()), display_name = 'Deleted user'
  WHERE user_id = target_uid;

  DELETE FROM divitap.blocked_inviters WHERE blocker_id = target_uid OR blocked_id = target_uid;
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

-- ---------------------------------------------------------------------------------------------------
-- 7. Grants
-- ---------------------------------------------------------------------------------------------------
DO $$
DECLARE
  fn TEXT;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'divitap.is_group_member(uuid, uuid)',
    'divitap.group_is_empty(uuid)',
    'divitap.member_is_settled(uuid)',
    'divitap.block_inviter(uuid)',
    'divitap.my_invitations()',
    'divitap.preview_invite_link(text)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
    END IF;
  END LOOP;

  -- Only called from SECURITY DEFINER code (the room trigger and join_from_invite).
  REVOKE EXECUTE ON FUNCTION divitap.assert_group_has_room(uuid, int) FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION divitap.assert_group_has_room(uuid, int) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE EXECUTE ON FUNCTION divitap.assert_group_has_room(uuid, int) FROM authenticated;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON divitap.schema_health FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON divitap.schema_health FROM authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON divitap.blocked_inviters TO authenticated;
  END IF;
END $$;
