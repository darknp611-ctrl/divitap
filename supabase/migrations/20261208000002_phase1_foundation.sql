-- Phase 1 Foundation: Auth profiles, friends, groups, append-only ledger, audit log, personal spaces, consent, and RLS.

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS divitap;

DO $$
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    CREATE TABLE auth.users (
      id UUID PRIMARY KEY,
      email TEXT
    );
  END IF;

  IF to_regprocedure('auth.uid()') IS NULL THEN
    EXECUTE $fn$
      CREATE FUNCTION auth.uid() RETURNS UUID
      LANGUAGE sql STABLE AS $body$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $body$;
    $fn$;
  END IF;
END $$;

-- Shared trigger to guarantee append-only tables can never be updated or deleted
CREATE OR REPLACE FUNCTION divitap.forbid_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Table %.% is append-only; UPDATE and DELETE are forbidden', TG_TABLE_SCHEMA, TG_TABLE_NAME;
END;
$$;

-- 1. Profiles
CREATE TABLE IF NOT EXISTS divitap.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  default_currency CHAR(3) NOT NULL DEFAULT 'USD',
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Friends (placeholder members supported when friend_user_id IS NULL)
CREATE TABLE IF NOT EXISTS divitap.friends (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  friend_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  placeholder_email TEXT,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Groups & Members
CREATE TABLE IF NOT EXISTS divitap.groups (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS divitap.group_members (
  id UUID PRIMARY KEY,
  group_id UUID NOT NULL REFERENCES divitap.groups(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  placeholder_name TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  left_at TIMESTAMPTZ,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION divitap.is_group_member(target_group_id UUID, target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM divitap.group_members gm
    WHERE gm.group_id = target_group_id
      AND gm.user_id = target_user_id
      AND gm.left_at IS NULL
  );
$$;

-- 4. Append-only Ledger Entries (edits/deletes/settlements/disputes/comments are new rows)
CREATE TABLE IF NOT EXISTS divitap.ledger_entries (
  id UUID PRIMARY KEY,
  idempotency_key UUID NOT NULL UNIQUE,
  entry_kind TEXT NOT NULL CHECK (
    entry_kind IN ('EXPENSE', 'EDIT', 'DELETE', 'SETTLEMENT', 'DISPUTE_OPEN', 'DISPUTE_RESOLVE', 'COMMENT')
  ),
  target_entry_id UUID REFERENCES divitap.ledger_entries(id),
  group_id UUID REFERENCES divitap.groups(id),
  friend_link_id UUID REFERENCES divitap.friends(id),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  counterparty_user_id UUID REFERENCES auth.users(id),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency CHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  exchange_rate_micros BIGINT NOT NULL DEFAULT 1000000 CHECK (exchange_rate_micros > 0),
  split_type TEXT CHECK (
    split_type IN ('equal', 'exact', 'percent', 'shares', 'adjustment', 'manual_itemized')
  ),
  splits_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  description TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_group ON divitap.ledger_entries (group_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_creator ON divitap.ledger_entries (created_by, created_at);

DROP TRIGGER IF EXISTS trg_ledger_append_only ON divitap.ledger_entries;
CREATE TRIGGER trg_ledger_append_only
BEFORE UPDATE OR DELETE ON divitap.ledger_entries
FOR EACH ROW EXECUTE FUNCTION divitap.forbid_ledger_mutation();

-- 5. Append-only Audit Log
CREATE TABLE IF NOT EXISTS divitap.audit_log (
  id UUID PRIMARY KEY,
  actor_user_id UUID NOT NULL REFERENCES auth.users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_audit_append_only ON divitap.audit_log;
CREATE TRIGGER trg_audit_append_only
BEFORE UPDATE OR DELETE ON divitap.audit_log
FOR EACH ROW EXECUTE FUNCTION divitap.forbid_ledger_mutation();

-- 6. Private Personal Spaces & Entries
CREATE TABLE IF NOT EXISTS divitap.personal_spaces (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS divitap.personal_entries (
  id UUID PRIMARY KEY,
  idempotency_key UUID NOT NULL UNIQUE,
  space_id UUID NOT NULL REFERENCES divitap.personal_spaces(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency CHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  category TEXT NOT NULL DEFAULT 'General',
  merchant TEXT NOT NULL DEFAULT '',
  month_key CHAR(7) NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  is_reimbursable BOOLEAN NOT NULL DEFAULT FALSE,
  reimbursement_status TEXT NOT NULL DEFAULT 'none' CHECK (
    reimbursement_status IN ('none', 'awaiting_payment', 'reimbursed')
  ),
  is_month_closing BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Consent Records
CREATE TABLE IF NOT EXISTS divitap.consent_records (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Revoke UPDATE/DELETE on append-only tables from PUBLIC and Supabase app roles if present
REVOKE UPDATE, DELETE ON divitap.ledger_entries FROM PUBLIC;
REVOKE UPDATE, DELETE ON divitap.audit_log FROM PUBLIC;

DO $$
DECLARE
  r TEXT;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE UPDATE, DELETE ON divitap.ledger_entries FROM %I', r);
    EXECUTE format('REVOKE UPDATE, DELETE ON divitap.audit_log FROM %I', r);
  END LOOP;
END $$;

-- Account deletion helper: deletes private data and anonymizes profile while keeping shared ledger intact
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
  DELETE FROM divitap.personal_entries WHERE owner_user_id = target_uid;
  DELETE FROM divitap.personal_spaces WHERE owner_user_id = target_uid;
  DELETE FROM divitap.consent_records WHERE user_id = target_uid;
  UPDATE divitap.profiles
  SET display_name = 'Deleted user',
      deleted_at = NOW()
  WHERE id = target_uid;
END;
$$;

-- Enable & Force Row-Level Security on all user data tables
ALTER TABLE divitap.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE divitap.friends ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.friends FORCE ROW LEVEL SECURITY;

ALTER TABLE divitap.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.groups FORCE ROW LEVEL SECURITY;

ALTER TABLE divitap.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.group_members FORCE ROW LEVEL SECURITY;

ALTER TABLE divitap.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.ledger_entries FORCE ROW LEVEL SECURITY;

ALTER TABLE divitap.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.audit_log FORCE ROW LEVEL SECURITY;

ALTER TABLE divitap.personal_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.personal_spaces FORCE ROW LEVEL SECURITY;

ALTER TABLE divitap.personal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.personal_entries FORCE ROW LEVEL SECURITY;

ALTER TABLE divitap.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE divitap.consent_records FORCE ROW LEVEL SECURITY;

-- Policies
DROP POLICY IF EXISTS profiles_select ON divitap.profiles;
CREATE POLICY profiles_select ON divitap.profiles
  FOR SELECT USING (id = auth.uid());

DROP POLICY IF EXISTS profiles_insert ON divitap.profiles;
CREATE POLICY profiles_insert ON divitap.profiles
  FOR INSERT WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS profiles_update ON divitap.profiles;
CREATE POLICY profiles_update ON divitap.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS friends_select ON divitap.friends;
CREATE POLICY friends_select ON divitap.friends
  FOR SELECT USING (owner_user_id = auth.uid() OR friend_user_id = auth.uid());

DROP POLICY IF EXISTS friends_insert ON divitap.friends;
CREATE POLICY friends_insert ON divitap.friends
  FOR INSERT WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS friends_update ON divitap.friends;
CREATE POLICY friends_update ON divitap.friends
  FOR UPDATE USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS groups_select ON divitap.groups;
CREATE POLICY groups_select ON divitap.groups
  FOR SELECT USING (created_by = auth.uid() OR divitap.is_group_member(id, auth.uid()));

DROP POLICY IF EXISTS groups_insert ON divitap.groups;
CREATE POLICY groups_insert ON divitap.groups
  FOR INSERT WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS groups_update ON divitap.groups;
CREATE POLICY groups_update ON divitap.groups
  FOR UPDATE USING (divitap.is_group_member(id, auth.uid())) WITH CHECK (divitap.is_group_member(id, auth.uid()));

DROP POLICY IF EXISTS group_members_select ON divitap.group_members;
CREATE POLICY group_members_select ON divitap.group_members
  FOR SELECT USING (user_id = auth.uid() OR divitap.is_group_member(group_id, auth.uid()));

DROP POLICY IF EXISTS group_members_insert ON divitap.group_members;
CREATE POLICY group_members_insert ON divitap.group_members
  FOR INSERT WITH CHECK (
    divitap.is_group_member(group_id, auth.uid())
    OR EXISTS (SELECT 1 FROM divitap.groups g WHERE g.id = group_id AND g.created_by = auth.uid())
  );

DROP POLICY IF EXISTS group_members_update ON divitap.group_members;
CREATE POLICY group_members_update ON divitap.group_members
  FOR UPDATE USING (divitap.is_group_member(group_id, auth.uid()));

DROP POLICY IF EXISTS ledger_select ON divitap.ledger_entries;
CREATE POLICY ledger_select ON divitap.ledger_entries
  FOR SELECT USING (
    created_by = auth.uid()
    OR counterparty_user_id = auth.uid()
    OR (group_id IS NOT NULL AND divitap.is_group_member(group_id, auth.uid()))
  );

DROP POLICY IF EXISTS ledger_insert ON divitap.ledger_entries;
CREATE POLICY ledger_insert ON divitap.ledger_entries
  FOR INSERT WITH CHECK (
    created_by = auth.uid()
    AND (group_id IS NULL OR divitap.is_group_member(group_id, auth.uid()))
  );

DROP POLICY IF EXISTS audit_select ON divitap.audit_log;
CREATE POLICY audit_select ON divitap.audit_log
  FOR SELECT USING (actor_user_id = auth.uid());

DROP POLICY IF EXISTS audit_insert ON divitap.audit_log;
CREATE POLICY audit_insert ON divitap.audit_log
  FOR INSERT WITH CHECK (actor_user_id = auth.uid());

DROP POLICY IF EXISTS personal_spaces_all ON divitap.personal_spaces;
CREATE POLICY personal_spaces_all ON divitap.personal_spaces
  FOR ALL USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS personal_entries_all ON divitap.personal_entries;
CREATE POLICY personal_entries_all ON divitap.personal_entries
  FOR ALL USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS consent_records_all ON divitap.consent_records;
CREATE POLICY consent_records_all ON divitap.consent_records
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
