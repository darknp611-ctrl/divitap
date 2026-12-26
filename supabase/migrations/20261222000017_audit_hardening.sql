-- Fixes from docs/reports/code-audit-2026-12-22.md. Safe to run twice.
--   1. An invitation dies with its sender's membership (a removed member could rejoin with their own old link).
--   2. Balance links: only a hash of the token is stored, and updates obey the same limits as inserts.
--   3. A settlement recorded by mistake can be deleted, and a phone with a slow clock cannot lose an edit.
--   4. Least privilege: no DELETE grant where no DELETE policy exists; trigger functions are not callable.
--   5. Indexes on foreign keys; policies evaluate auth.uid() once per query instead of once per row.
--   6. Table comments.
-- Rollback: docs/operations/rollbacks.md.

-- ---------------------------------------------------------------------------------------------------
-- 1. Invitations
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION divitap.drop_invites_of_leaver()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
BEGIN
  DELETE FROM divitap.group_invites WHERE group_id = NEW.group_id AND invited_by = NEW.user_id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_group_members_leaver_invites ON divitap.group_members;
CREATE TRIGGER trg_group_members_leaver_invites AFTER UPDATE OF left_at ON divitap.group_members
FOR EACH ROW WHEN (OLD.left_at IS NULL AND NEW.left_at IS NOT NULL AND NEW.user_id IS NOT NULL)
EXECUTE FUNCTION divitap.drop_invites_of_leaver();

-- Invitations left over from members who are already gone.
DELETE FROM divitap.group_invites i
WHERE NOT EXISTS (
  SELECT 1 FROM divitap.group_members m
  WHERE m.group_id = i.group_id AND m.user_id = i.invited_by AND m.left_at IS NULL
);

-- Same as 20261217000012, plus the sender check: the trigger above and an accept can run at the same time.
CREATE OR REPLACE FUNCTION divitap.join_from_invite(inv divitap.group_invites)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
DECLARE
  uid UUID := auth.uid();
  name TEXT := divitap.account_display_name(uid);
BEGIN
  -- FOR SHARE waits for a removal that is still being committed, then sees its result.
  PERFORM 1 FROM divitap.group_members m
  WHERE m.group_id = inv.group_id AND m.user_id = inv.invited_by AND m.left_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This invitation is not valid any more' USING ERRCODE = 'no_data_found';
  END IF;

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
-- 2. Balance links
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION divitap.share_token_hash(p_token TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- Tokens the app makes are 'jvr_' plus 32 hex characters, so 64 hex characters means already hashed.
UPDATE divitap.balance_share_links
SET share_token = divitap.share_token_hash(share_token)
WHERE share_token !~ '^[0-9a-f]{64}$';

CREATE OR REPLACE FUNCTION divitap.limit_share_link()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = divitap, public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.share_token IS DISTINCT FROM OLD.share_token THEN
    NEW.share_token := divitap.share_token_hash(NEW.share_token);
  END IF;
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
CREATE TRIGGER trg_share_link_limits BEFORE INSERT OR UPDATE ON divitap.balance_share_links
FOR EACH ROW EXECUTE FUNCTION divitap.limit_share_link();

CREATE OR REPLACE FUNCTION divitap.get_readonly_balance_link(p_token TEXT)
RETURNS TABLE (
  title TEXT,
  currency CHAR(3),
  summary_json JSONB,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
  SELECT b.title, b.currency, b.summary_json, b.created_at
  FROM divitap.balance_share_links b
  WHERE b.share_token = divitap.share_token_hash(p_token)
    AND b.revoked_at IS NULL
    AND (b.expires_at IS NULL OR b.expires_at > NOW())
  LIMIT 1;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 3. Ledger targets
-- ---------------------------------------------------------------------------------------------------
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
  IF NEW.entry_kind IN ('EDIT', 'DISPUTE_OPEN', 'DISPUTE_RESOLVE') AND t.entry_kind <> 'EXPENSE' THEN
    RAISE EXCEPTION '% can only target an expense', NEW.entry_kind USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.entry_kind = 'DELETE' AND t.entry_kind NOT IN ('EXPENSE', 'SETTLEMENT') THEN
    RAISE EXCEPTION 'DELETE can only target an expense or a settlement' USING ERRCODE = 'check_violation';
  END IF;
  -- A change cannot happen before the thing it changes. Balances ignore such a row, so a phone whose
  -- clock is behind would silently lose the edit.
  IF NEW.created_at <= t.created_at THEN
    NEW.created_at := t.created_at + INTERVAL '1 millisecond';
  END IF;
  RETURN NEW;
END;
$$;

-- Same as 20261217000012, except that a deleted settlement no longer counts.
-- Mirrors packages/core/src/ledger.ts (computeNetBalances).
CREATE OR REPLACE FUNCTION divitap.member_is_settled(p_member_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
-- VOLATILE on purpose: after taking the group lock it must see rows committed while it waited.
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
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
      SELECT r.* FROM divitap.ledger_entries r
      WHERE r.group_id = g AND r.entry_kind IN ('EXPENSE', 'SETTLEMENT')
        AND NOT EXISTS (
          SELECT 1 FROM divitap.ledger_entries d
          WHERE d.group_id = g AND d.entry_kind = 'DELETE' AND d.target_entry_id = r.id AND d.created_at >= r.created_at
        )
    ),
    edits AS (
      SELECT ed.*,
             GREATEST(r.version, COALESCE(MAX(ed.version) OVER (
               PARTITION BY ed.target_entry_id ORDER BY ed.created_at, ed.id
               ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)) AS floor_version
      FROM divitap.ledger_entries ed
      JOIN roots r ON r.id = ed.target_entry_id AND r.entry_kind = 'EXPENSE'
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

-- ---------------------------------------------------------------------------------------------------
-- 4. Least privilege
-- ---------------------------------------------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
BEGIN
  -- PostgreSQL lets everyone run a new function unless told otherwise. The link trigger runs as the caller.
  REVOKE EXECUTE ON FUNCTION divitap.share_token_hash(text) FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION divitap.share_token_hash(text) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION divitap.share_token_hash(text) TO authenticated;
    -- RLS already refuses these (no DELETE policy); without the grant a future policy mistake stays harmless.
    REVOKE DELETE ON divitap.groups, divitap.group_members, divitap.friends, divitap.profiles,
      divitap.recurring_expenses FROM authenticated;
    -- Server-only tables, in case an older blanket grant is ever replayed.
    REVOKE ALL ON divitap.invite_send_log, divitap.schema_health FROM authenticated;
  END IF;

  FOR r IN
    SELECT p.oid::regprocedure AS fn FROM pg_proc p
    WHERE p.pronamespace = 'divitap'::regnamespace AND p.prorettype = 'trigger'::regtype
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', r.fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', r.fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', r.fn);
    END IF;
  END LOOP;

  -- Every function gets a fixed search_path, not only the SECURITY DEFINER ones.
  FOR r IN
    SELECT p.oid::regprocedure AS fn FROM pg_proc p
    WHERE p.pronamespace = 'divitap'::regnamespace AND p.proconfig IS NULL
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = divitap, public, pg_temp', r.fn);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------------------
-- 5. Indexes and policy speed
-- ---------------------------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_friends_owner ON divitap.friends (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_friends_friend_user ON divitap.friends (friend_user_id) WHERE friend_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_groups_created_by ON divitap.groups (created_by);
CREATE INDEX IF NOT EXISTS idx_group_members_user ON divitap.group_members (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ledger_target ON divitap.ledger_entries (target_entry_id) WHERE target_entry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ledger_friend_link ON divitap.ledger_entries (friend_link_id) WHERE friend_link_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ledger_counterparty ON divitap.ledger_entries (counterparty_user_id) WHERE counterparty_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_actor ON divitap.audit_log (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_personal_spaces_owner ON divitap.personal_spaces (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_personal_entries_space ON divitap.personal_entries (space_id);
CREATE INDEX IF NOT EXISTS idx_consent_user ON divitap.consent_records (user_id);
CREATE INDEX IF NOT EXISTS idx_budgets_space ON divitap.budgets (space_id);
CREATE INDEX IF NOT EXISTS idx_budgets_owner ON divitap.budgets (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_recurring_group ON divitap.recurring_expenses (group_id) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_recurring_friend ON divitap.recurring_expenses (friend_link_id) WHERE friend_link_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_recurring_created_by ON divitap.recurring_expenses (created_by);
CREATE INDEX IF NOT EXISTS idx_merchant_rules_group ON divitap.merchant_rules (target_group_id) WHERE target_group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_share_links_owner ON divitap.balance_share_links (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_share_links_group ON divitap.balance_share_links (group_id) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_group_invites_member ON divitap.group_invites (member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_group_invites_sender ON divitap.group_invites (invited_by);
CREATE INDEX IF NOT EXISTS idx_blocked_inviters_blocked ON divitap.blocked_inviters (blocked_id);

-- Same rules, faster: (SELECT auth.uid()) runs once per query, a bare auth.uid() once per row.
DO $$
DECLARE
  r RECORD;
  once CONSTANT TEXT := '( SELECT auth.uid() AS uid)';
BEGIN
  FOR r IN SELECT tablename, policyname, qual, with_check FROM pg_policies WHERE schemaname = 'divitap'
  LOOP
    IF r.qual IS NOT NULL THEN
      EXECUTE format('ALTER POLICY %I ON divitap.%I USING (%s)', r.policyname, r.tablename,
        replace(replace(r.qual, once, 'auth.uid()'), 'auth.uid()', once));
    END IF;
    IF r.with_check IS NOT NULL THEN
      EXECUTE format('ALTER POLICY %I ON divitap.%I WITH CHECK (%s)', r.policyname, r.tablename,
        replace(replace(r.with_check, once, 'auth.uid()'), 'auth.uid()', once));
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------------------
-- 6. Comments (shown in the Supabase table editor)
-- ---------------------------------------------------------------------------------------------------
COMMENT ON TABLE divitap.profiles IS 'One row per account: the name other people see. Private to its owner.';
COMMENT ON TABLE divitap.friends IS 'People a user splits with one to one. The row stays when the friend is removed, because ledger rows point at it.';
COMMENT ON TABLE divitap.groups IS 'Shared expense groups. Every active member has equal rights.';
COMMENT ON TABLE divitap.group_members IS 'Members and name-only placeholders. left_at marks a person who left; rows are never deleted.';
COMMENT ON TABLE divitap.group_invites IS 'Open invitations. Link codes are stored as hashes. Written only by create_group_invite.';
COMMENT ON TABLE divitap.invite_send_log IS 'Invitations sent in the last day, for the daily limits. No client access.';
COMMENT ON TABLE divitap.blocked_inviters IS 'People whose invitations a user no longer wants to see.';
COMMENT ON TABLE divitap.ledger_entries IS 'Append-only ledger. An edit or delete is a new row that points at the original.';
COMMENT ON TABLE divitap.audit_log IS 'Append-only record of account actions.';
COMMENT ON TABLE divitap.balance_share_links IS 'Read-only balance snapshots that anyone with the token can open. Only a hash of the token is stored.';
COMMENT ON TABLE divitap.recurring_expenses IS 'Recurring rules. The app currently keeps these on the device.';
COMMENT ON TABLE divitap.personal_spaces IS 'Private spending profiles. The app currently keeps these on the device.';
COMMENT ON TABLE divitap.personal_entries IS 'Private entries in a personal space. The app currently keeps these on the device.';
COMMENT ON TABLE divitap.budgets IS 'Private budgets. The app currently keeps these on the device.';
COMMENT ON TABLE divitap.merchant_rules IS 'Private merchant-to-category rules. The app currently keeps these on the device.';
COMMENT ON TABLE divitap.consent_records IS 'Which consents a user gave, and when.';
COMMENT ON TABLE divitap.user_preferences IS 'Private app preferences.';
COMMENT ON TABLE divitap.entitlements IS 'Plan of each user. Clients can only read their own row.';
COMMENT ON TABLE divitap.schema_health IS 'Deployment marker. No client access.';
