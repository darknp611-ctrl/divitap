# Keep the free Supabase project awake

Free Supabase projects pause after about a week without activity (check current Supabase docs for the exact rule). A paused project means the app cannot sync until someone restores it in the dashboard.

## Plan
1. **Health function (drafted, not deployed):** `supabase/functions/health/index.ts` returns `{"ok":true}`, uses no database and no keys. Deploy after review:
   `npx supabase functions deploy health --no-verify-jwt` (needs `supabase link`, which is a user step; W5 did not run it).
2. **Monitor (free account, user step, see USER-TODO):** UptimeRobot or Better Stack free plan, HTTP check every 5-60 minutes (any interval of at most a few days works), alert by email.
   - Monitor A: `https://<ref>.supabase.co/functions/v1/health` expects 200 and body containing `"ok":true`.
   - Monitor B (counts as real database activity): `https://<ref>.supabase.co/rest/v1/` with header `apikey: <anon key>`. The anon key is public by design; this request goes through PostgREST to the database.
3. **Not verified:** whether Edge Function calls alone count as activity against the pause rule. Keep Monitor B until Supabase documentation or a week of observation shows otherwise.

## If it does pause
Open the Supabase dashboard, press Restore project, wait a few minutes. Data is kept for the restore window; check current Supabase terms for how long. Take a backup first when possible (`backup-restore.md`).

## Cost
Zero on free plans of both services. The upgrade that removes the pause is the paid Supabase plan: see `upgrade-triggers.md`.
