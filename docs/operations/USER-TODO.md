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

<<<<<<< HEAD
### TODO-003 — Sentry free account for crash reports
- **Workstream:** W6
- **Why queued:** needs your signup and a DSN; the app must be rebuilt with the SDK.
- **Exact steps for user:** create a free Sentry project (React Native), copy the DSN into EAS secrets as `SENTRY_DSN` (never into git), then resume the run.
- **Expected time:** 15 min
- **What the run did in the meantime:** error IDs, scrubbed log buffer and the in-app Report a bug sheet, plus `setErrorSink` so Sentry plugs in with a few lines.

### TODO-004 — Decide on plaintext share tokens
- **Workstream:** W5
- **Why queued:** changing token storage affects existing share links; your call. See BUG-001 in FOUND-BUGS.md.
- **Expected time:** 5 min
=======
### TODO-W2-1 — Review and apply draft migration `personal_space_kind`
- **Workstream:** W2
- **Why queued:** the run never applies anything to hosted Supabase.
- **Exact steps for user:** review `supabase/migrations/20261220000015_personal_space_kind.sql` (rollback note inside), then run `supabase db push`.
- **Expected time:** 5 min
- **What the run did in the meantime:** profiles and debt accounts work fully on-device; nothing syncs `kind` yet.
- **What happens after user completes:** a later sync slice can upload `kind`.
>>>>>>> origin/w2/personal
