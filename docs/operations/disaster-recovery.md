# Disaster recovery drill runbook

Run quarterly and before launch. Needs about 2 hours. Goal: prove you can meet RPO 24 h / RTO 4 h (`backup-restore.md`).

| Scenario | First move | Recovery |
|---|---|---|
| Bad release (app crashes or wrong numbers) | Roll back the OTA update (`ota-updates.md`), 5 minutes | Fix, publish to `preview`, test, then `production` |
| Bad migration | Do not run more SQL. Backup now if the DB still answers | New rollback migration (`rollbacks.md`), tested on scratch first |
| Project paused | Restore in the dashboard (`keep-alive-setup.md`) | Fix the monitor so it cannot recur |
| Data deleted/corrupted | Stop the app writing if possible (OTA flag or Supabase pause) | Restore latest dump to a new project, repoint the app |
| Secret leaked | Rotate (`secrets-rotation.md`) | Check logs for misuse |
| Lost Expo/Google/Supabase account | Use recovery codes from the offline store | Contact vendor support |

## Drill steps
1. Pick the newest backup; record its age (that is your real RPO).
2. Start the clock. Create the scratch project or local stack.
3. Restore (`backup-restore.md`), re-apply grants, run all `supabase/tests/*.sql` against it.
4. Point a **preview** build at it (EAS `preview` environment variables), sign in, open a group, add an expense, see it sync.
5. Stop the clock; compare with RTO. Record: date, backup age, time, what broke, what to fix. Append to `docs/operations/DECISIONS.md`.
6. Delete the scratch project/database.

Status: never run. W5 drafted this runbook only.
