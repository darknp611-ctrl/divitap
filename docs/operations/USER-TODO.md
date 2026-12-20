# Queue for the user

### TODO-001 — Settings HTML reference is missing
- **Workstream:** W3
- **Why queued:** `design/reference/` has no `settings*.html` (only the Home change-log .docx, 9 HTML pages and ~50 screenshots).
- **Exact steps for user:** put the Settings mockup at `design/reference/divitap_settings.html` (any `settings*.html` name works) and resume with `.claude/resume-prompt.md`.
- **Expected time:** 2 min
- **What the run did in the meantime:** continued with W4 onward. Settings already has the profile card and theme picker from the earlier redesign.
- **What happens after user completes:** W3 restyles Settings from the HTML.

### TODO-002 — Merge PR #16 and docs branch
- **Workstream:** all
- **Why queued:** the run never merges. PR #16 (plus button, splash logo, bottom band) is cherry-picked into `feat/autonomous-run`; `docs/adaptive-levels` is the base.
- **Exact steps for user:** merge PR #16 and review `docs/adaptive-levels` when convenient.
- **Expected time:** 5 min

### TODO-W5-1 — Review then run supabase db push (migration 14)
- **Workstream:** W5
- **Why queued:** `supabase/migrations/20261220000014_secdef_search_path_pg_temp.sql` adds `pg_temp` to the search_path of all SECURITY DEFINER functions. Tested on a scratch database only; the run never touches the hosted project.
- **Exact steps for user:** read the file, then run `npx supabase db push` (after your own `supabase link`). Rollback note is in the file header and `docs/operations/rollbacks.md`.
- **Expected time:** 10 min
- **What the run did in the meantime:** nothing else depends on it.
- **What happens after user completes:** `secdef_search_path_test.sql` passes against hosted-equivalent schema.

### TODO-W5-2 — Free uptime monitor and health function
- **Workstream:** W5
- **Why queued:** needs a free UptimeRobot or Better Stack account (user-owned) and `supabase functions deploy`, which needs a login/link.
- **Exact steps for user:** follow `docs/operations/keep-alive-setup.md` (create account, add the two monitors, deploy `health`).
- **Expected time:** 20 min
- **What the run did in the meantime:** drafted `supabase/functions/health/` with a test; nothing deployed.
- **What happens after user completes:** the free Supabase project no longer pauses from inactivity.

### TODO-W5-3 — Confirm hosted auth settings, 2FA and first backup
- **Workstream:** W5
- **Why queued:** dashboard-only settings and a database password the run must not hold.
- **Exact steps for user:** tick the checklist in `docs/operations/auth-hardening.md` (2FA on Supabase, GitHub, Expo, Play; email confirmation on; password length 8+); then run `scripts/db-backup.ps1` once and do the restore drill in `docs/operations/backup-restore.md`.
- **Expected time:** 60 min
- **What the run did in the meantime:** wrote the script (syntax-checked only) and runbooks.
- **What happens after user completes:** RPO/RTO targets are proven rather than assumed.
