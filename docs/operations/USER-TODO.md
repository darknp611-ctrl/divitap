# Queue for the user

### TODO-001 — RESOLVED: Settings HTML reference was missing (user supplied it)
- **Workstream:** W3
- **Why queued:** `design/reference/` has no `settings*.html` (only the Home change-log .docx, 9 HTML pages and ~50 screenshots).
- **Exact steps for user:** put the Settings mockup at `design/reference/divitap_settings.html` (any `settings*.html` name works) and resume with `/resume`.
- **Expected time:** 2 min
- **What the run did in the meantime:** continued with W4 onward. Settings already has the profile card and theme picker from the earlier redesign.
- **What happens after user completes:** W3 restyles Settings from the HTML.

### TODO-002 — Merge PR #16 and docs branch
- **Workstream:** all
- **Why queued:** the run never merges. PR #16 (plus button, splash logo, bottom band) is cherry-picked into `feat/autonomous-run`; `docs/adaptive-levels` is the base.
- **Exact steps for user:** merge PR #16 and review `docs/adaptive-levels` when convenient.
- **Expected time:** 5 min

### TODO-W2-1 — Review and apply draft migration `personal_space_kind`
- **Workstream:** W2
- **Why queued:** the run never applies anything to hosted Supabase.
- **Exact steps for user:** review `supabase/migrations/20261220000015_personal_space_kind.sql` (rollback note inside), then run `supabase db push`.
- **Expected time:** 5 min
- **What the run did in the meantime:** profiles and debt accounts work fully on-device; nothing syncs `kind` yet.
- **What happens after user completes:** a later sync slice can upload `kind`.
### TODO-003 — UPDATED: Sentry free account for crash reports (wiring now done, only your DSN is missing)
- **Workstream:** W6 (continued in audit/phase0-device-pass)
- **Why queued:** needs your signup and a DSN; no code or build step is left for us to do.
- **Exact steps for user:** create a free Sentry project (React Native platform), copy its DSN, and set `EXPO_PUBLIC_SENTRY_DSN` in `apps/mobile/.env.local` (never commit it) or as an EAS secret for release builds.
- **Expected time:** 10 min
- **What the run did in the meantime:** installed `@sentry/react-native`, added its Expo config plugin, and wired `setErrorSink` to `Sentry.captureException` in `apps/mobile/src/sentry.ts` - with no DSN set this is a verified no-op (unit-tested), so nothing changed for users today. Only the already-redacted `{ name, message, stack, context }` report would ever leave the device.
- **What happens after user completes:** rebuild the debug APK (native deps changed - needs a fresh `expo prebuild`), trigger a test error on-device, confirm it lands in the Sentry dashboard with no PII, then the same DSN goes into EAS secrets for release builds.

### TODO-004 — Decide on plaintext share tokens
- **Workstream:** W5
- **Why queued:** changing token storage affects existing share links; your call. See BUG-001 in FOUND-BUGS.md.
- **Expected time:** 5 min
### TODO-005 — Merge order for the workstream PRs

Merge #24, #17, #18, #20, #19, #22, #21, #23 into `feat/autonomous-run`, one at a time. They conflict on shared docs, `packages/core/src/index.ts` and `App.tsx`; keep both sides (this was already done on the local `w-test` branch). Then merge `feat/autonomous-run` into `main` and decide on PR #16.
### TODO-W7 — Legal drafts need lawyer review
- **Workstream:** W7
- **Why queued:** drafts in `docs/legal/` are templates, not legal advice. Existing `privacy-policy.md` and `terms.md` were kept; new fuller drafts are `privacy-policy-draft.md` and `terms-draft.md`.
- **Exact steps for user:** fill the placeholders (company, contact, governing law), then work through `docs/legal/lawyer-checklist.md` with counsel.
- **Expected time:** 1 hour to fill, plus lawyer time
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
### TODO-W8-1 — Review and apply the entitlements migration
- **Workstream:** W8
- **Why queued:** `supabase/migrations/20261220000016_entitlements.sql` is a draft; the run never applies migrations to the hosted project. Tested only on a throwaway local database (migrations 1-13 except the pg_cron one, then `supabase/tests/entitlements_test.sql`: passed).
- **Exact steps for user:** read the migration (owner can read own row, clients cannot write), run `npm run test:db`, then `supabase db push`. Nothing in the app reads this table yet.
- **Expected time:** 10 min
- **What the run did in the meantime:** the app keeps the plan on the phone (debug builds use a test purchase; release builds stay Free).
- **What happens after user completes:** a later task can add the server-side writer and make the app read the row.

### TODO-W8-2 — Real store billing
- **Workstream:** W8
- **Status (2026-12-25):** Google Play is built; follow [google-play-billing.md](google-play-billing.md). The rest of this entry is about Apple.
- **Why queued:** needs an Apple Developer account and products in the store.
- **Exact steps for user:** create the accounts and a "premium" subscription or one-time product in each store, then ask for the BillingProvider implementation (`packages/core/src/billing.ts` interface).
- **Expected time:** 1-2 h plus store review time
- **What the run did in the meantime:** release builds show "Billing not connected yet" and stay Free; debug builds use a mock purchase.
- **What happens after user completes:** swap the mock for the real provider; the paywall needs no change.

## Audit follow-ups (2026-12-24)
- **Migration 22 on the live database:** done on 2026-12-24.
- **Publish the balance page and the updated invite page:** they carry the public Supabase address and public key; after that `LINK_BASE` in `BalanceLinkCard.tsx` can be set.
- **Crash reports:** `EXPO_PUBLIC_SENTRY_DSN`, plus the three upload secrets in `release.md`.
- **Billing:** the app and server code are ready; the account steps are in [google-play-billing.md](google-play-billing.md).
- **Parser updates:** a real signing key pair; every remote update is refused until then.
- **Overlay permission:** `SYSTEM_ALERT_WINDOW` is only used by the optional quick banner; remove it if Play review objects.
