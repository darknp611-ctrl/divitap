-- Design 2 (docs/architecture/sync/02-parent-first-upload.md): groups, members and friends upload before
-- ledger rows; who paid is stored and checked; people join groups only by accepting an invitation.

-- 0. The plain-Postgres auth.users stub (phase 1) gains the columns invitations match on.
--    Real Supabase already has them, and its auth.users is not ours to alter.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'email_confirmed_at') THEN
    ALTER TABLE auth.users ADD COLUMN email_confirmed_at TIMESTAMPTZ;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'phone') THEN
    ALTER TABLE auth.users ADD COLUMN phone TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'phone_confirmed_at') THEN
    ALTER TABLE auth.users ADD COLUMN phone_confirmed_at TIMESTAMPTZ;
  END IF;
END $$;

-- 1. Who paid, and a server-side check that the money adds up.
ALTER TABLE divitap.ledger_entries ADD COLUMN IF NOT EXISTS payers_json JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION divitap.check_ledger_amounts()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  item JSONB;
  paid_sum NUMERIC := 0;
  split_sum NUMERIC := 0;
BEGIN
  IF NEW.entry_kind NOT IN ('EXPENSE', 'SETTLEMENT') THEN
    RETURN NEW;
  END IF;
  IF jsonb_typeof(NEW.payers_json) <> 'array' OR jsonb_typeof(NEW.splits_json) <> 'array' THEN
    RAISE EXCEPTION 'payers_json and splits_json must be arrays' USING ERRCODE = 'check_violation';
  END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(NEW.payers_json) LOOP
    IF jsonb_typeof(item->'paidMinor') <> 'number'
       OR (item->>'paidMinor')::numeric < 0
       OR (item->>'paidMinor')::numeric <> trunc((item->>'paidMinor')::numeric) THEN
      RAISE EXCEPTION 'paidMinor must be a non-negative whole number' USING ERRCODE = 'check_violation';
    END IF;
    paid_sum := paid_sum + (item->>'paidMinor')::numeric;
  END LOOP;
  FOR item IN SELECT * FROM jsonb_array_elements(NEW.splits_json) LOOP
    IF jsonb_typeof(item->'shareMinor') <> 'number'
       OR (item->>'shareMinor')::numeric < 0
       OR (item->>'shareMinor')::numeric <> trunc((item->>'shareMinor')::numeric) THEN
      RAISE EXCEPTION 'shareMinor must be a non-negative whole number' USING ERRCODE = 'check_violation';
    END IF;
    split_sum := split_sum + (item->>'shareMinor')::numeric;
  END LOOP;
  IF paid_sum <> NEW.amount_minor OR split_sum <> NEW.amount_minor THEN
    RAISE EXCEPTION 'payers (%) and splits (%) must each add up to amount_minor (%)',
      paid_sum, split_sum, NEW.amount_minor USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_amounts ON divitap.ledger_entries;
CREATE TRIGGER trg_ledger_amounts
BEFORE INSERT ON divitap.ledger_entries
FOR EACH ROW EXECUTE FUNCTION divitap.check_ledger_amounts();

-- 2. Columns the phone already has, plus a version for optimistic updates.
ALTER TABLE divitap.groups ADD COLUMN IF NOT EXISTS group_mode TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE divitap.groups ADD COLUMN IF NOT EXISTS trip_currency TEXT;
ALTER TABLE divitap.groups ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE divitap.groups ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE divitap.group_members ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE divitap.group_members ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE divitap.group_members ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE divitap.friends ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE divitap.friends ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'groups_group_mode_check') THEN
    ALTER TABLE divitap.groups ADD CONSTRAINT groups_group_mode_check
      CHECK (group_mode IN ('standard', 'household', 'trip'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION divitap.bump_version()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.version := OLD.version + 1;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_groups_version ON divitap.groups;
CREATE TRIGGER trg_groups_version BEFORE UPDATE ON divitap.groups
FOR EACH ROW EXECUTE FUNCTION divitap.bump_version();
DROP TRIGGER IF EXISTS trg_group_members_version ON divitap.group_members;
CREATE TRIGGER trg_group_members_version BEFORE UPDATE ON divitap.group_members
FOR EACH ROW EXECUTE FUNCTION divitap.bump_version();
DROP TRIGGER IF EXISTS trg_friends_version ON divitap.friends;
CREATE TRIGGER trg_friends_version BEFORE UPDATE ON divitap.friends
FOR EACH ROW EXECUTE FUNCTION divitap.bump_version();

-- 3. Membership rules. A real person joins only through accept_group_invite*.
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_members_group_user ON divitap.group_members (group_id, user_id);

DROP POLICY IF EXISTS group_members_insert ON divitap.group_members;
CREATE POLICY group_members_insert ON divitap.group_members
  FOR INSERT WITH CHECK (
    -- A placeholder (name only), added by a member or the group's creator.
    (user_id IS NULL AND (
      divitap.is_group_member(group_id, auth.uid())
      OR EXISTS (SELECT 1 FROM divitap.groups g WHERE g.id = group_id AND g.created_by = auth.uid())
    ))
    -- The creator's own owner row.
    OR (user_id = auth.uid() AND role = 'owner'
        AND EXISTS (SELECT 1 FROM divitap.groups g WHERE g.id = group_id AND g.created_by = auth.uid()))
  );

DROP POLICY IF EXISTS group_members_update ON divitap.group_members;
CREATE POLICY group_members_update ON divitap.group_members
  FOR UPDATE
  USING (
    user_id = auth.uid()
    OR (user_id IS NULL AND EXISTS (SELECT 1 FROM divitap.groups g WHERE g.id = group_id AND g.created_by = auth.uid()))
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (user_id IS NULL AND EXISTS (SELECT 1 FROM divitap.groups g WHERE g.id = group_id AND g.created_by = auth.uid()))
  );

-- Through the Data API nobody changes which person or group a member row is, or its role.
-- The SECURITY DEFINER functions below (accept, account deletion) run as the owner and may.
CREATE OR REPLACE FUNCTION divitap.guard_member_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND (NEW.user_id IS DISTINCT FROM OLD.user_id
          OR NEW.group_id IS DISTINCT FROM OLD.group_id
          OR NEW.role IS DISTINCT FROM OLD.role) THEN
    RAISE EXCEPTION 'user_id, group_id and role of a member cannot be changed directly'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_group_members_identity ON divitap.group_members;
CREATE TRIGGER trg_group_members_identity BEFORE UPDATE ON divitap.group_members
FOR EACH ROW EXECUTE FUNCTION divitap.guard_member_identity();

-- 4. Invitations. Readable only by the inviter; the invitee goes through the functions below.
CREATE TABLE IF NOT EXISTS divitap.group_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES divitap.groups(id) ON DELETE CASCADE,
  member_id UUID REFERENCES divitap.group_members(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('link', 'email', 'phone')),
  target TEXT,
  token_hash TEXT UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '14 days',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((channel = 'link') = (token_hash IS NOT NULL)),
  CHECK ((channel = 'link') = (target IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_group_invites_target ON divitap.group_invites (group_id, channel, target)
  WHERE target IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_group_invites_target ON divitap.group_invites (channel, target);

ALTER TABLE divitap.group_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.group_invites FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS group_invites_select ON divitap.group_invites;
CREATE POLICY group_invites_select ON divitap.group_invites
  FOR SELECT USING (invited_by = auth.uid());
DROP POLICY IF EXISTS group_invites_delete ON divitap.group_invites;
CREATE POLICY group_invites_delete ON divitap.group_invites
  FOR DELETE USING (invited_by = auth.uid());
-- No INSERT or UPDATE policy: invites are created only by create_group_invite.

-- Every invitation sent, kept one day for the daily limits. Deleting or accepting an invite does not
-- reset the count. Only create_group_invite touches it (RLS on, no policies).
CREATE TABLE IF NOT EXISTS divitap.invite_send_log (
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  target TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_invite_send_log ON divitap.invite_send_log (invited_by, sent_at);
ALTER TABLE divitap.invite_send_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.invite_send_log FORCE ROW LEVEL SECURITY;

-- 80 random bits as 16 Crockford base32 characters (no I, L, O, U), short enough to type as a code.
CREATE OR REPLACE FUNCTION divitap.new_invite_token()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  alphabet CONSTANT TEXT := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  raw BYTEA := substring(uuid_send(gen_random_uuid()) FROM 1 FOR 6)
               || substring(uuid_send(gen_random_uuid()) FROM 11 FOR 4);
  bits BIT(80) := ('x' || encode(raw, 'hex'))::bit(80);
  token TEXT := '';
BEGIN
  -- Bytes 1-6 and 11-14 of a v4 UUID are fully random (version and variant bits are elsewhere).
  FOR i IN 0..15 LOOP
    token := token || substr(alphabet, substring(bits FROM i * 5 + 1 FOR 5)::int + 1, 1);
  END LOOP;
  RETURN token;
END;
$$;

CREATE OR REPLACE FUNCTION divitap.invite_token_hash(p_token TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  -- Codes are typed by hand: ignore case, spaces and dashes.
  SELECT encode(sha256(convert_to(upper(regexp_replace(p_token, '[\s-]', '', 'g')), 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION divitap.normalize_invite_target(p_channel TEXT, p_target TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_channel
    WHEN 'email' THEN lower(btrim(p_target))
    -- Supabase stores phone numbers as digits without '+'.
    WHEN 'phone' THEN regexp_replace(p_target, '\D', '', 'g')
    ELSE NULL
  END;
$$;

-- Creates an invite and returns the token for a link, or NULL for email and phone. The caller learns
-- nothing about whether the target has an account.
CREATE OR REPLACE FUNCTION divitap.create_group_invite(
  p_group_id UUID,
  p_channel TEXT,
  p_target TEXT DEFAULT NULL,
  p_member_id UUID DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
DECLARE
  uid UUID := auth.uid();
  norm TEXT := divitap.normalize_invite_target(p_channel, p_target);
  token TEXT;
BEGIN
  IF uid IS NULL OR NOT divitap.is_group_member(p_group_id, uid) THEN
    RAISE EXCEPTION 'Only a member of the group can invite to it' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_channel NOT IN ('link', 'email', 'phone') THEN
    RAISE EXCEPTION 'Unknown invite channel' USING ERRCODE = 'check_violation';
  END IF;
  IF p_channel = 'email' AND (norm IS NULL OR norm !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'Not an email address' USING ERRCODE = 'check_violation';
  END IF;
  IF p_channel = 'phone' AND (norm IS NULL OR length(norm) NOT BETWEEN 8 AND 15) THEN
    RAISE EXCEPTION 'Not a phone number' USING ERRCODE = 'check_violation';
  END IF;
  IF p_member_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM divitap.group_members m
    WHERE m.id = p_member_id AND m.group_id = p_group_id AND m.user_id IS NULL AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Only a placeholder of this group can be claimed' USING ERRCODE = 'check_violation';
  END IF;

  DELETE FROM divitap.group_invites WHERE expires_at <= NOW();
  DELETE FROM divitap.invite_send_log WHERE sent_at <= NOW() - INTERVAL '1 day';

  IF (SELECT COUNT(*) FROM divitap.invite_send_log WHERE invited_by = uid) >= 20 THEN
    RAISE EXCEPTION 'Too many invitations today' USING ERRCODE = 'P0001';
  END IF;
  IF norm IS NOT NULL AND (SELECT COUNT(*) FROM divitap.invite_send_log
      WHERE invited_by = uid AND channel = p_channel AND target = norm) >= 3 THEN
    RAISE EXCEPTION 'Too many invitations to this address today' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO divitap.invite_send_log (invited_by, channel, target) VALUES (uid, p_channel, norm);

  IF p_channel = 'link' THEN
    token := divitap.new_invite_token();
    INSERT INTO divitap.group_invites (group_id, member_id, invited_by, channel, token_hash)
    VALUES (p_group_id, p_member_id, uid, 'link', divitap.invite_token_hash(token));
    RETURN token;
  END IF;

  -- One open invite per group and target: a repeat refreshes it.
  INSERT INTO divitap.group_invites (group_id, member_id, invited_by, channel, target)
  VALUES (p_group_id, p_member_id, uid, p_channel, norm)
  ON CONFLICT (group_id, channel, target) WHERE target IS NOT NULL
  DO UPDATE SET member_id = EXCLUDED.member_id, invited_by = EXCLUDED.invited_by,
                expires_at = NOW() + INTERVAL '14 days';
  RETURN NULL;
END;
$$;

-- Invitations addressed to the caller's confirmed email or verified phone.
CREATE OR REPLACE FUNCTION divitap.my_invitations()
RETURNS TABLE (invite_id UUID, group_name TEXT, inviter_name TEXT, expires_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  SELECT i.id, g.name, COALESCE(p.display_name, iu.raw_user_meta_data->>'full_name', 'Someone'), i.expires_at
  FROM divitap.group_invites i
  JOIN divitap.groups g ON g.id = i.group_id
  LEFT JOIN divitap.profiles p ON p.id = i.invited_by
  -- The app sets no profile row; sign-up keeps the name the user typed here.
  LEFT JOIN auth.users iu ON iu.id = i.invited_by
  JOIN auth.users u ON u.id = auth.uid()
  WHERE i.expires_at > NOW()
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
  SELECT g.name, COALESCE(p.display_name, iu.raw_user_meta_data->>'full_name', 'Someone'), i.expires_at
  FROM divitap.group_invites i
  JOIN divitap.groups g ON g.id = i.group_id
  LEFT JOIN divitap.profiles p ON p.id = i.invited_by
  LEFT JOIN auth.users iu ON iu.id = i.invited_by
  WHERE auth.uid() IS NOT NULL
    AND i.channel = 'link'
    AND i.token_hash = divitap.invite_token_hash(p_token)
    AND i.expires_at > NOW();
$$;

-- Joins the group named by an invite row already removed from the table. The caller never picks
-- the member row: the invite's own placeholder is claimed, or a new member row is added.
CREATE OR REPLACE FUNCTION divitap.join_from_invite(inv divitap.group_invites)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
DECLARE
  uid UUID := auth.uid();
  name TEXT := (SELECT display_name FROM divitap.profiles WHERE id = uid);
BEGIN
  IF divitap.is_group_member(inv.group_id, uid) THEN
    RAISE EXCEPTION 'Already a member of this group' USING ERRCODE = 'unique_violation';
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
  DELETE FROM divitap.group_invites
  WHERE channel = 'link' AND token_hash = divitap.invite_token_hash(p_token) AND expires_at > NOW()
  RETURNING * INTO inv;
  IF inv.id IS NULL THEN
    RAISE EXCEPTION 'This invitation is not valid any more' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN divitap.join_from_invite(inv);
END;
$$;

CREATE OR REPLACE FUNCTION divitap.accept_group_invite_by_id(p_invite_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
DECLARE
  inv divitap.group_invites;
BEGIN
  DELETE FROM divitap.group_invites i
  WHERE i.id = p_invite_id AND i.id IN (SELECT invite_id FROM divitap.my_invitations())
  RETURNING i.* INTO inv;
  IF inv.id IS NULL THEN
    RAISE EXCEPTION 'This invitation is not valid any more' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN divitap.join_from_invite(inv);
END;
$$;

CREATE OR REPLACE FUNCTION divitap.decline_group_invite_by_id(p_invite_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  DELETE FROM divitap.group_invites i
  WHERE i.id = p_invite_id AND i.id IN (SELECT invite_id FROM divitap.my_invitations());
$$;

-- The client API cannot clear a phone number; this clears the caller's own.
CREATE OR REPLACE FUNCTION divitap.remove_my_phone()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE auth.users SET phone = NULL, phone_confirmed_at = NULL WHERE id = auth.uid();
END;
$$;

-- 5. Account deletion also removes invitations sent by or addressed to the user, clears the phone,
--    and anonymizes the user's member names. Runs before the email is overwritten.
CREATE OR REPLACE FUNCTION divitap.delete_invites_for_account(target_uid UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  DELETE FROM divitap.invite_send_log WHERE invited_by = target_uid;
  DELETE FROM divitap.group_invites i
  USING auth.users u
  WHERE u.id = target_uid
    AND (i.invited_by = target_uid
         OR (i.channel = 'email' AND i.target = lower(u.email))
         OR (i.channel = 'phone' AND u.phone IS NOT NULL
             AND i.target = regexp_replace(u.phone, '\D', '', 'g')));
  UPDATE divitap.group_members SET display_name = 'Deleted user' WHERE user_id = target_uid;
  UPDATE auth.users SET phone = NULL, phone_confirmed_at = NULL WHERE id = target_uid;
$$;

-- Same as 20261208000005, plus the invitation cleanup first.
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

-- 6. Grants: functions callable only by signed-in users; helpers not callable at all.
DO $$
DECLARE
  fn TEXT;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'divitap.create_group_invite(uuid, text, text, uuid)',
    'divitap.my_invitations()',
    'divitap.preview_invite_link(text)',
    'divitap.accept_group_invite(text)',
    'divitap.accept_group_invite_by_id(uuid)',
    'divitap.decline_group_invite_by_id(uuid)',
    'divitap.remove_my_phone()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
    END IF;
  END LOOP;

  FOREACH fn IN ARRAY ARRAY[
    'divitap.join_from_invite(divitap.group_invites)',
    'divitap.delete_invites_for_account(uuid)',
    'divitap.new_invite_token()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', fn);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, DELETE ON divitap.group_invites TO authenticated;
  END IF;
END $$;
