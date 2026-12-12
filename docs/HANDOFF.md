## Current state (2026-12-11, branch `phase/3-launch-polish`)
- Step 0 done: graphify map in `graphify-out/` (gitignored), earlier work committed, all checks green including `assembleDebug`.
- Step 1 (colours): spec `.dev/docs/color-roles.md` reviewed, preview `.dev/docs/color-preview.html`, **waiting for owner approval**. Electric aqua = #7DF9FF.
- Step 2 (backend/sync): attack test + RLS fix committed; share-token fix committed. Five designs in `.dev/docs/sync-*.md` reviewed, **waiting for owner approval**. Owner decided 2026-12-11: personal data stays local (D-b); people join groups only by accepting an invitation sent by link/code, email or phone number, with an optional verified phone on the account (D-a). Owner setup needed: email confirmation on + SMTP provider, SMS provider for phone.
- Known open security issue: `group_members_insert` / `group_members_update` are too loose (see sync-2 D-a). Fix ships with Design 2.
- Owner request for Step 3 (2026-12-11): replace Home's "Add expense" button with a round + button at the bottom right; tapping it lists the user's three most-used groups (existing `groupUsage` ranking in `App.tsx`) plus "Other". Use the existing `FloatingActionButton` from `packages/ui`.
- Next: owner approvals, then implement colours and designs 1 -> 5 in order; Steps 3 and 4 after.

# Handoff
- **Branch:** `phase/2-splitwise-redesign` (uncommitted working tree; see "Changed" below).
- **Done in this pass (verified: lint, typecheck, 45 unit tests, DB tests on embedded Postgres in both a plain and a Supabase-like setup):**
  - Play Store blockers: release signing from env/gradle properties (`plugins/withJuvaruCapture.js`), new icon/adaptive icon/splash, permissions cleanup and `allowBackup=false` (`app.json`), battery settings intent instead of the restricted permission, `expo-splash-screen` added, account deletion scrubs the auth identity, CI permissions narrowed, `release.yml` builds a signed `.aab`.
  - Backend: migration `20261208000005` (Data API grants for `juvaru`, idempotency keys as TEXT, account deletion), `supabase/config.jsonc` exposes the `juvaru` schema, sync errors classified (`classifySyncError`), signed-out and pre-sign-in entries no longer burn retries.
  - Design: new palette and radii in `design/tokens.json`, Home balance hero, Welcome screen logo (`Logo` component), sentence-case status labels, `docs/DESIGN.md` rewritten.
- **Human To-Do:** see `docs/RELEASE.md` (create upload key, secrets, Pages, support email, Supabase dashboard settings). Run `npx expo prebuild --platform android --clean` before the next build. Install the new dependency with `npm install`. Look at every screen on a device: the redesign has not been seen rendered.
- **Known gaps (not fixed):** sign-in does not migrate `local-me` data to the real user id, groups/friends/members are never uploaded and nothing is pulled down (shared sync is one-way and ledger-only), password-reset deep link has no in-app handler, only `en` and `fr`, most screens use hardcoded English Title Case labels, list screens use `ScrollView`.
- **Exact Commands:** `npm run lint; npm run typecheck; npm run test` and `npm run test:db` (needs `psql`).
