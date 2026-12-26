-- A friend can link their own DiviTap account to the row someone keeps for them, so 1:1 expenses reach both people.
--   1. A one-time friend code (only its hash is stored), made by the row's owner and accepted by the friend.
--   2. Both people read every entry on the link, from before it too; rows are not changed.
--   3. Pictures: a linked friend is a contact in both directions, because both agreed to the link.
--   4. New ledger rows are announced to phones that have that group open (Supabase Realtime, same read rules).
-- Additive. Rollback: docs/operations/rollbacks.md.

-- 1. The friend's side of a row -----------------------------------------------------------------------
ALTER TABLE divitap.friends ADD COLUMN IF NOT EXISTS owner_name TEXT;
ALTER TABLE divitap.friends ADD COLUMN IF NOT EXISTS friend_removed_at TIMESTAMPTZ;
COMMENT ON COLUMN divitap.friends.owner_name IS 'The owner''s name as the linked friend sees it, copied when the code was accepted.';
COMMENT ON COLUMN divitap.friends.friend_removed_at IS 'Set by the linked friend when they remove the owner from their own list. The owner''s list does not change.';

-- The linked friend may only take the row off their own list; the owner may not do that for them.
DROP POLICY IF EXISTS friends_update_linked ON divitap.friends;
CREATE POLICY friends_update_linked ON divitap.friends
  FOR UPDATE USING (friend_user_id = (SELECT auth.uid())) WITH CHECK (friend_user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION divitap.guard_friend_side()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = divitap, public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF NEW.owner_name IS DISTINCT FROM OLD.owner_name THEN
    RAISE EXCEPTION 'owner_name of a friend cannot be changed directly' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.owner_user_id = auth.uid() THEN
    IF NEW.friend_removed_at IS DISTINCT FROM OLD.friend_removed_at THEN
      RAISE EXCEPTION 'friend_removed_at belongs to the linked friend' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF (NEW.display_name, NEW.placeholder_email, NEW.claimed_at, NEW.removed_at, NEW.created_at)
        IS DISTINCT FROM (OLD.display_name, OLD.placeholder_email, OLD.claimed_at, OLD.removed_at, OLD.created_at) THEN
    RAISE EXCEPTION 'a linked friend can only change friend_removed_at' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION divitap.guard_friend_side() FROM PUBLIC;
DROP TRIGGER IF EXISTS trg_friends_side ON divitap.friends;
CREATE TRIGGER trg_friends_side BEFORE UPDATE ON divitap.friends
FOR EACH ROW EXECUTE FUNCTION divitap.guard_friend_side();

DROP POLICY IF EXISTS friends_insert ON divitap.friends;
CREATE POLICY friends_insert ON divitap.friends
  FOR INSERT WITH CHECK (owner_user_id = (SELECT auth.uid()) AND friend_user_id IS NULL AND owner_name IS NULL AND friend_removed_at IS NULL);

-- 2. Friend codes. Only the functions below touch this table (RLS on, no policies, no grants).
CREATE TABLE IF NOT EXISTS divitap.friend_invites (
  friend_id UUID PRIMARY KEY REFERENCES divitap.friends(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '14 days'
);
CREATE INDEX IF NOT EXISTS idx_friend_invites_sender ON divitap.friend_invites (invited_by);
ALTER TABLE divitap.friend_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.friend_invites FORCE ROW LEVEL SECURITY;
COMMENT ON TABLE divitap.friend_invites IS 'Open friend codes, one per friend row: a new code replaces the old one. Only the hash of a code is stored.';

CREATE OR REPLACE FUNCTION divitap.create_friend_invite(p_friend_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
DECLARE
  uid UUID := auth.uid();
  token TEXT;
BEGIN
  IF uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM divitap.friends f
    WHERE f.id = p_friend_id AND f.owner_user_id = uid AND f.friend_user_id IS NULL AND f.removed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Only your own friend without an account can be invited' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM divitap.friend_invites WHERE expires_at <= NOW();
  DELETE FROM divitap.invite_send_log WHERE sent_at <= NOW() - INTERVAL '1 day';
  -- One daily limit for group and friend invitations together.
  IF (SELECT COUNT(*) FROM divitap.invite_send_log WHERE invited_by = uid) >= 20 THEN
    RAISE EXCEPTION 'Too many invitations today' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO divitap.invite_send_log (invited_by, channel, target) VALUES (uid, 'friend', NULL);

  token := divitap.new_invite_token();
  INSERT INTO divitap.friend_invites (friend_id, invited_by, token_hash)
  VALUES (p_friend_id, uid, divitap.invite_token_hash(token))
  ON CONFLICT (friend_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = NOW() + INTERVAL '14 days';
  RETURN token;
END;
$$;

CREATE OR REPLACE FUNCTION divitap.accept_friend_invite(p_token TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
DECLARE
  uid UUID := auth.uid();
  inv divitap.friend_invites;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to accept an invitation' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM divitap.friend_invites i
  WHERE i.token_hash = divitap.invite_token_hash(p_token) AND i.expires_at > NOW()
    AND NOT EXISTS (SELECT 1 FROM divitap.blocked_inviters b WHERE b.blocker_id = uid AND b.blocked_id = i.invited_by)
  RETURNING i.* INTO inv;
  IF inv.friend_id IS NULL THEN
    RAISE EXCEPTION 'This invitation is not valid any more' USING ERRCODE = 'no_data_found';
  END IF;
  -- An error below also brings the code back, so opening your own link does not use it up.
  IF inv.invited_by = uid THEN
    RAISE EXCEPTION 'This is your own invitation' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1 FROM divitap.friends f
    WHERE f.removed_at IS NULL AND f.friend_removed_at IS NULL
      AND ((f.owner_user_id = inv.invited_by AND f.friend_user_id = uid) OR (f.owner_user_id = uid AND f.friend_user_id = inv.invited_by))
  ) THEN
    RAISE EXCEPTION 'You are already friends' USING ERRCODE = 'unique_violation';
  END IF;
  UPDATE divitap.friends
  SET friend_user_id = uid, claimed_at = NOW(), owner_name = divitap.account_display_name(inv.invited_by)
  WHERE id = inv.friend_id AND owner_user_id = inv.invited_by AND friend_user_id IS NULL AND removed_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This invitation is not valid any more' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN inv.friend_id;
END;
$$;

-- A code dies with the friend row it was made for, and with its sender's account.
CREATE OR REPLACE FUNCTION divitap.drop_invite_of_removed_friend()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
BEGIN
  DELETE FROM divitap.friend_invites WHERE friend_id = NEW.id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_friends_removed_invite ON divitap.friends;
CREATE TRIGGER trg_friends_removed_invite AFTER UPDATE OF removed_at ON divitap.friends
FOR EACH ROW WHEN (NEW.removed_at IS NOT NULL) EXECUTE FUNCTION divitap.drop_invite_of_removed_friend();

CREATE OR REPLACE FUNCTION divitap.forget_deleted_friend()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
BEGIN
  DELETE FROM divitap.friend_invites WHERE invited_by = NEW.id;
  UPDATE divitap.friends SET owner_name = 'Deleted user' WHERE owner_user_id = NEW.id AND owner_name IS NOT NULL;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_profiles_deleted_friend ON divitap.profiles;
CREATE TRIGGER trg_profiles_deleted_friend AFTER UPDATE OF deleted_at ON divitap.profiles
FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION divitap.forget_deleted_friend();

CREATE OR REPLACE FUNCTION divitap.purge_expired_invites()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
  DELETE FROM divitap.group_invites WHERE expires_at <= NOW();
  DELETE FROM divitap.friend_invites WHERE expires_at <= NOW();
  DELETE FROM divitap.invite_send_log WHERE sent_at < NOW() - INTERVAL '2 days';
$$;

-- 3. Entries on a link ---------------------------------------------------------------------------------
DROP POLICY IF EXISTS ledger_select ON divitap.ledger_entries;
CREATE POLICY ledger_select ON divitap.ledger_entries
  FOR SELECT USING (
    created_by = (SELECT auth.uid())
    OR counterparty_user_id = (SELECT auth.uid())
    OR (group_id IS NOT NULL AND divitap.is_group_member(group_id, (SELECT auth.uid())))
    OR (friend_link_id IS NOT NULL AND friend_link_id IN (
      SELECT f.id FROM divitap.friends f
      WHERE f.owner_user_id = (SELECT auth.uid()) OR f.friend_user_id = (SELECT auth.uid())
    ))
  );

-- As in 20261217000012, except that the linked friend cannot add to a link either person has ended.
DROP POLICY IF EXISTS ledger_insert ON divitap.ledger_entries;
CREATE POLICY ledger_insert ON divitap.ledger_entries
  FOR INSERT WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (group_id IS NULL OR divitap.is_group_member(group_id, (SELECT auth.uid())))
    AND (
      friend_link_id IS NULL
      OR EXISTS (
        SELECT 1 FROM divitap.friends f
        WHERE f.id = friend_link_id
          AND (f.owner_user_id = (SELECT auth.uid())
            OR (f.friend_user_id = (SELECT auth.uid()) AND f.removed_at IS NULL AND f.friend_removed_at IS NULL))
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

-- 4. Pictures --------------------------------------------------------------------------------------------
-- owner_name is set only by accept_friend_invite, so it proves that the friend agreed to the link.
CREATE OR REPLACE FUNCTION divitap.can_see_avatar(p_owner UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM divitap.profiles p
    WHERE p.id = p_owner AND p.deleted_at IS NULL AND auth.uid() IS NOT NULL
      AND (p.avatar_visibility = 'contacts' OR (p.avatar_visibility = 'chosen' AND auth.uid() = ANY (p.avatar_viewers)))
      AND (
        EXISTS (
          SELECT 1 FROM divitap.friends f
          WHERE f.removed_at IS NULL AND f.friend_removed_at IS NULL
            AND ((f.owner_user_id = p.id AND f.friend_user_id = auth.uid()) OR (f.owner_user_id = auth.uid() AND f.friend_user_id = p.id AND f.owner_name IS NOT NULL))
        )
        OR EXISTS (
          SELECT 1 FROM divitap.group_members mine JOIN divitap.group_members theirs ON theirs.group_id = mine.group_id
          WHERE mine.user_id = auth.uid() AND mine.left_at IS NULL AND theirs.user_id = p.id AND theirs.left_at IS NULL
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION divitap.shared_avatars()
RETURNS TABLE (user_id UUID, avatar TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public, pg_temp
AS $$
  SELECT p.id, p.avatar FROM divitap.profiles p
  WHERE p.avatar IS NOT NULL
    AND p.id IN (
      SELECT f.owner_user_id FROM divitap.friends f WHERE f.friend_user_id = auth.uid()
      UNION
      SELECT f.friend_user_id FROM divitap.friends f WHERE f.owner_user_id = auth.uid() AND f.friend_user_id IS NOT NULL
      UNION
      SELECT theirs.user_id FROM divitap.group_members mine JOIN divitap.group_members theirs ON theirs.group_id = mine.group_id
      WHERE mine.user_id = auth.uid()
    )
    AND p.id <> auth.uid()
    AND divitap.can_see_avatar(p.id);
$$;

-- 5. Grants and Realtime -----------------------------------------------------------------------------------
DO $$
DECLARE
  fn TEXT;
BEGIN
  REVOKE ALL ON divitap.friend_invites FROM PUBLIC;
  REVOKE EXECUTE ON FUNCTION divitap.drop_invite_of_removed_friend() FROM PUBLIC;
  REVOKE EXECUTE ON FUNCTION divitap.forget_deleted_friend() FROM PUBLIC;
  REVOKE EXECUTE ON FUNCTION divitap.create_friend_invite(uuid) FROM PUBLIC;
  REVOKE EXECUTE ON FUNCTION divitap.accept_friend_invite(text) FROM PUBLIC;
  FOREACH fn IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = fn) THEN
      EXECUTE format('REVOKE ALL ON divitap.friend_invites FROM %I', fn);
      EXECUTE format('REVOKE EXECUTE ON FUNCTION divitap.guard_friend_side(), divitap.drop_invite_of_removed_friend(), divitap.forget_deleted_friend(), divitap.create_friend_invite(uuid), divitap.accept_friend_invite(text) FROM %I', fn);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION divitap.create_friend_invite(uuid), divitap.accept_friend_invite(text) TO authenticated;
  END IF;
  -- Supabase only: plain Postgres has no such publication.
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'divitap' AND tablename = 'ledger_entries') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE divitap.ledger_entries;
  END IF;
END $$;
