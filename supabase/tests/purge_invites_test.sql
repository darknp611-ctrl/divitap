-- Expired invitations and old send-log rows (which hold invited addresses) are deleted; current ones stay.
BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('e0000000-0000-0000-0000-0000000000e1', 'purge-a@example.com', NOW())
ON CONFLICT (id) DO NOTHING;
INSERT INTO divitap.groups (id, name, created_by) VALUES
  ('e2000000-0000-0000-0000-0000000000e2', 'Purge', 'e0000000-0000-0000-0000-0000000000e1');
INSERT INTO divitap.group_invites (id, group_id, invited_by, channel, target, expires_at) VALUES
  ('e3000000-0000-0000-0000-0000000000e3', 'e2000000-0000-0000-0000-0000000000e2', 'e0000000-0000-0000-0000-0000000000e1', 'email', 'old@example.com', NOW() - INTERVAL '1 minute'),
  ('e3000000-0000-0000-0000-0000000000e4', 'e2000000-0000-0000-0000-0000000000e2', 'e0000000-0000-0000-0000-0000000000e1', 'email', 'new@example.com', NOW() + INTERVAL '14 days');
INSERT INTO divitap.invite_send_log (invited_by, channel, target, sent_at) VALUES
  ('e0000000-0000-0000-0000-0000000000e1', 'email', 'old@example.com', NOW() - INTERVAL '3 days'),
  ('e0000000-0000-0000-0000-0000000000e1', 'email', 'new@example.com', NOW());

SELECT divitap.purge_expired_invites();

DO $$
DECLARE n_jobs INT;
BEGIN
  IF (SELECT COUNT(*) FROM divitap.group_invites WHERE group_id = 'e2000000-0000-0000-0000-0000000000e2') <> 1
     OR EXISTS (SELECT 1 FROM divitap.group_invites WHERE target = 'old@example.com') THEN
    RAISE EXCEPTION 'expired invite not purged, or current one removed';
  END IF;
  IF EXISTS (SELECT 1 FROM divitap.invite_send_log WHERE target = 'old@example.com')
     OR NOT EXISTS (SELECT 1 FROM divitap.invite_send_log WHERE target = 'new@example.com') THEN
    RAISE EXCEPTION 'old send-log row kept, or recent one removed';
  END IF;
  -- pg_cron is absent on plain Postgres (CI); the schedule is only checked where the extension exists.
  IF to_regclass('cron.job') IS NOT NULL THEN
    EXECUTE $q$SELECT count(*) FROM cron.job WHERE jobname = 'divitap-purge-expired-invites'$q$ INTO n_jobs;
    IF n_jobs = 0 THEN
      RAISE EXCEPTION 'daily purge job not scheduled';
    END IF;
  END IF;
END $$;

ROLLBACK;
