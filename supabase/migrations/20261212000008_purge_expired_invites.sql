-- Invitations hold other people's email addresses (and, later, phone numbers). Keep them only as long
-- as needed: unanswered invites expire after 14 days, and the send log only counts the last day for
-- the daily limits. Runs daily; also callable by the service role.

CREATE OR REPLACE FUNCTION divitap.purge_expired_invites()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = divitap, public
AS $$
  DELETE FROM divitap.group_invites WHERE expires_at <= NOW();
  DELETE FROM divitap.invite_send_log WHERE sent_at < NOW() - INTERVAL '2 days';
$$;

REVOKE ALL ON FUNCTION divitap.purge_expired_invites() FROM PUBLIC, anon, authenticated;

-- pg_cron ships with Supabase but not with plain Postgres (CI); there the function still exists, only the schedule is skipped.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    -- Scheduling by name replaces an existing job of the same name, so re-running this is safe.
    PERFORM cron.schedule('divitap-purge-expired-invites', '17 3 * * *', 'SELECT divitap.purge_expired_invites()');
  END IF;
END $$;
