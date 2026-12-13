-- Members who joined through an invitation showed as "Unknown member": join_from_invite read the name
-- from divitap.profiles, but nothing ever created a profile, so the joined member row had no name.
-- The name the person typed at sign-up lives in auth.users.raw_user_meta_data.full_name.

-- 1. The best name we have for an account: profile, then the sign-up name, then the part of the email before @.
CREATE OR REPLACE FUNCTION divitap.account_display_name(p_uid UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  SELECT COALESCE(
    (SELECT NULLIF(btrim(p.display_name), '') FROM divitap.profiles p WHERE p.id = p_uid AND p.deleted_at IS NULL),
    (SELECT NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), '') FROM auth.users u WHERE u.id = p_uid),
    (SELECT NULLIF(split_part(u.email, '@', 1), '') FROM auth.users u WHERE u.id = p_uid),
    'Member'
  );
$$;
REVOKE ALL ON FUNCTION divitap.account_display_name(UUID) FROM PUBLIC, anon, authenticated;

-- 2. Every new account gets a profile, named from its sign-up name.
CREATE OR REPLACE FUNCTION divitap.create_profile_for_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
BEGIN
  INSERT INTO divitap.profiles (id, display_name)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), NULLIF(split_part(NEW.email, '@', 1), ''), 'Member')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_divitap_new_user_profile ON auth.users;
CREATE TRIGGER trg_divitap_new_user_profile AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION divitap.create_profile_for_new_user();

-- 3. Accounts created before this migration.
INSERT INTO divitap.profiles (id, display_name)
SELECT u.id,
       COALESCE(NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''), NULLIF(split_part(u.email, '@', 1), ''), 'Member')
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- 4. Joining uses the same name.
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

-- 5. Members who already joined without a name. The update bumps version and updated_at,
--    so every phone downloads the fixed name on its next sync.
UPDATE divitap.group_members
SET display_name = divitap.account_display_name(user_id)
WHERE user_id IS NOT NULL AND (display_name IS NULL OR btrim(display_name) = '');
