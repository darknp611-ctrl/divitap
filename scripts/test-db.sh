#!/usr/bin/env bash
set -euo pipefail

DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:5432/postgres}"

# Plain Postgres (CI) has no Supabase roles or auth schema. Create stubs with what the migrations and tests use.
# On Supabase this table already exists, so the statement is skipped.
psql "$DB_URL" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS auth.users (
  id UUID PRIMARY KEY,
  email TEXT,
  email_confirmed_at TIMESTAMPTZ,
  phone TEXT,
  phone_confirmed_at TIMESTAMPTZ,
  raw_user_meta_data JSONB
);
SQL

for f in supabase/migrations/*.sql; do
  echo "Applying migration: $f"
  psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$f" >/dev/null
done

for t in supabase/tests/*.sql; do
  echo "Running DB test: $t"
  psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$t" >/dev/null
done

echo "DB tests PASSED."
