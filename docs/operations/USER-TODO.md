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
### TODO-W2-1 — Review and apply draft migration `personal_space_kind`
- **Workstream:** W2
- **Why queued:** the run never applies anything to hosted Supabase.
- **Exact steps for user:** review `supabase/migrations/20261220000015_personal_space_kind.sql` (rollback note inside), then run `supabase db push`.
- **Expected time:** 5 min
- **What the run did in the meantime:** profiles and debt accounts work fully on-device; nothing syncs `kind` yet.
- **What happens after user completes:** a later sync slice can upload `kind`.
### TODO-W8-1 � Review and apply the entitlements migration
- **Workstream:** W8
- **Why queued:** `supabase/migrations/20261220000016_entitlements.sql` is a draft; the run never applies migrations to the hosted project. Tested only on a throwaway local database (migrations 1-13 except the pg_cron one, then `supabase/tests/entitlements_test.sql`: passed).
- **Exact steps for user:** read the migration (owner can read own row, clients cannot write), run `npm run test:db`, then `supabase db push`. Nothing in the app reads this table yet.
- **Expected time:** 10 min
- **What the run did in the meantime:** the app keeps the plan on the phone (debug builds use a test purchase; release builds stay Free).
- **What happens after user completes:** a later task can add the server-side writer and make the app read the row.

### TODO-W8-2 � Real store billing
- **Workstream:** W8
- **Why queued:** needs a paid Google Play Console account and an Apple Developer account, products set up in each store, and a billing library, none of which exist yet.
- **Exact steps for user:** create the accounts and a "premium" subscription or one-time product in each store, then ask for the BillingProvider implementation (`packages/core/src/billing.ts` interface).
- **Expected time:** 1-2 h plus store review time
- **What the run did in the meantime:** release builds show "Billing not connected yet" and stay Free; debug builds use a mock purchase.
- **What happens after user completes:** swap the mock for the real provider; the paywall needs no change.
