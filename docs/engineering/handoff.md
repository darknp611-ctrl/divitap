# Handoff (2026-12-26, Android integration)
- Merged PRs #30 and #31 into main. The combined branch includes #2–7, #9, #10, #12, #14, #16 and #26. The #16 fixes already landed in ab0904d. The current Maestro balance checks from 247d5b8 supersede the old #26 label.
- Android download target is the EAS preview APK. Verify the GitHub release asset and its commit before distribution. No store submission or database deployment is part of this task.

# Handoff (2026-12-24, branch `fix/audit-2026-12-24`, based on `feat/groups-friends-settle-back`)
- **Done in code:** two audit lists worked through: sync and crash fixes, versioned local database, instant sync on reconnect and live group updates, Undo, budgets, app lock, friend account linking, balance link web page, file splits, growing lists, large text and screen reader fixes, every screen translated, repository clean-up.
- **App structure:** `App.tsx` is only the shell; state is in `src/app/` (`useAppData`, `useAppActions`, `useAppLinks`, `useNavigationStack`, `AppRoutes`).
- **Texts:** components use `useT()` with a key and `{0}` values; `packages/ui` words come from `UiTextContext`. Saved text stays English on purpose: category names, "Settlement payment", undo and dispute notes. English wording is what the Maestro flows look for.
- **Local database:** a new column is a new entry in `STEPS` in `data/local/schema.ts`; never edit an old one.
- **Premium:** Personal "Where it went" charts are blurred for free users (`components/personal/LockedCharts.tsx`); seen on the test emulator in dark mode.
- **Plans:** Free is 3 payment alerts and 5 entries per day, Premium 25 alerts per day; receipt scan, charts, reports and budgets are Premium. Planned price: 2.99 a month, 30.49 a year. Google Play is built but not live: migration 23, the `play-billing` function and the owner steps in docs/operations/google-play-billing.md are open.
- **Server:** migrations 1 to 22 are on the live database (22 on 2026-12-24: friend codes, live updates).
- **Not tried on a phone:** friend linking, live updates, Undo bar, budgets, app lock, growing lists, large text, TalkBack, the translated screens.
- **Owner only:** see `docs/operations/USER-TODO.md`, section "Audit follow-ups (2026-12-24)".

# Handoff (2026-12-23, branch `feat/groups-friends-settle-back`)
- **Done in code (PR #30):** currency symbols; group name, icon and photo editing; Export CSV; balance link shown for 5 minutes and reused; slide to settle; searchable Settle Up; friend-only Add Expense and Settle Up; Android back closes what is open, then goes back, then Home, then exits. Hosted database is on migration 21. Plan: `docs/superpowers/plans/2026-12-23-groups-friends-settle-back.md`.
- **Invite links:** `utils/inviteLink.ts` points to `site/index.html`, live on GitHub Pages from the `gh-pages` branch, which holds only that file and `.nojekyll`. After changing the page, put the new copy on that branch too. The code stays after `#`. Balance links are separate and stay off.
- **Settlement notice:** posted by the phone itself after a sync (`settlementNews`, last 7 days, never on the first download). A closed app shows it only when opened again; real push needs Firebase from the owner and a new library.
- **Captured payments:** `routeLocalCapture` is the only way to file one into a profile; with several profiles a personal payment waits under All Profiles.
- **Group colours:** the number in `groups.logo` points into `groupColors` in `design/tokens.json`; add new colours at the end (ten at most) and never reorder. An older app shows such a group as its letter.
- **Reports:** `packages/core/src/designedReports.ts` decides the layout, `ReportPdf.kt` only paints it (Android only; iOS shows an error). The PDF needs `chartView`; the CSV is free.
- **Personal recurring payments** live only on the phone (`local_personal_recurring`) and are recorded at the next refresh after their date. The total of a normal profile is earned minus spent; debt profiles keep their own maths.
- **Payments (settlements)** open in the detail sheet. Correcting one saves an undo and a new payment together. Disputing one works since migration 21.
- **Hosted database is on migration 21** (applied 2026-12-24 with the owner's approval): payments can be disputed, and an edited personal entry reaches the owner's other phones.
- **Known limit:** a profile deleted on one phone stays on another phone that already downloaded it.
- **Rules to keep:** `LINK_BASE` in `BalanceLinkCard.tsx` stays `null` until the owner has a web address with a page behind it; settle several places only through `appendLocalLedgerEntries` (all or nothing); use `recordedId` when a person may be recorded by member id; a new inline menu needs `useBackToClose`.
- **Not tried on a phone:** group photo upload, a balance link while signed in, the CSV share sheet, a slide with several currencies, `sync1` / `sync2` flows.

# Handoff (2026-12-23, `feat/google-profile-import`, merged as PR #29)
- **Done in code:** green/red overall balance and a shorter balance card; Item Box cards fly to a bin, Personal, or Groups (a split only once it is saved); Home activity shows the last 24 hours; Google sign-in; name and picture editing with a choice of who sees the picture; email and password changes; CSV import with a preview (all or nothing); Need Help placeholder; sample data removed. Plan: `docs/superpowers/plans/2026-12-23-google-profile-import.md`. Hosted database is on migration 19.
- **Rules to keep:** a file import is one `import_batch` outbox item, never single rows; pictures only through `data/account.ts`, always JPEG, at most ten names per person; ignore auth links while `isGoogleSignInOpen()`; never sign out before exchanging an email-change link (it deletes the key the link needs).
- **Phone:** all DiviTap flows pass on a Galaxy S24 Ultra, the design freeze comparison is clean, and the card flights, CSV import and a real Google sign-in work. The owner confirmed the gallery photo and Manage Account. **Not separately confirmed:** an email or password change completed end to end.
- **Known limit:** friend links to real accounts do not exist on the server yet, so a shared picture reaches people who share a group.

# Handoff (2026-12-22, `feat/luxe-theme-personal-earnings`, merged as PR #28, tag `v1.0-baseline`)
- **Done:** rebuilt light and dark theme values, glass bottom bar with a solid fallback, live background, new buttons and chips; Itemized takes amounts per person and shares the rest equally; Personal ends at Recent Activities; Capture Payment has Expense / Earning; optional private sync of personal entries (off by default). Includes the audit branch below. Plan: `docs/superpowers/plans/2026-12-22-luxe-theme-personal-earnings.md`. Hosted database is on migration 18.
- **Rules to keep:** never use an endless `Animated.loop` (it redraws the phone at its full refresh rate; Home used 97% of a core); move the background only through native values at `motion.backdropFps`; personal rows are uploaded only through `queuePersonal`.
- **Consequences to know:** no screen can mark an entry reimbursable any more, so the employer report only lists older entries. Budgets, month closing and cashflow data are kept but have no screen.
- **Not tried:** personal sync with a real signed-in account on a phone; `sync1` / `sync2` flows; iOS; a real wallet payment.
- **Known small issues:** Recent Activities shows dates in UTC, so late evening entries can show the next day.

# Handoff (2026-12-22, branch `fix/audit-2026-12-22`)
- **Done:** the audit findings are fixed; what is still open is listed in section 0 of `docs/reports/code-audit-2026-12-22.md`. The hosted database is on migration 17.
- **Rules to keep:** open every local transaction with `inTransaction` (never nested); a foreign amount without a known rate has `baseCurrency: null` and is shown as "not converted", never 1:1; use `CaptureStore.get(context)`, never the constructor.
- **Owner:** GitHub branch protection, secret scanning and private reporting; Supabase password settings; old commits still hold the redacted personal data; support email.
- **Next:** build iOS on a Mac, test the network half of sync (`supabaseClient.ts`), translate the remaining labels.

# Handoff (2026-12-18, PR #13 `feat/ui-redesign-complete`)
- Done and verified on the Galaxy Tab: redesign (dark + real light theme, remembered across restarts), live backdrop, Personal income/cashflow/budgets/sample data, Settings profile card + theme picker. 12 Maestro flows pass (animations must be off, see `testing.md`). 153 unit tests pass.
- Done since: phone-size fixes, Expense detail sheet, Home arc, local permanent capture delete, "Get today's rate" button. Open: re-run Maestro and check Trash delete + rate button on a device; no pixel-exact comparison with the HTML (mockups need an internet-loaded stylesheet; compared against the owner's phone screenshots by eye).
- Note: commit f3f11e7 swept in the owner's pending `apps/mobile/package.json` / lockfile hunks (a `license` line, `react-dom`, `react-native-web`).
- Latest debug APK: see the PR #13 release assets (the newest `pr13-test-*`).

## Current state (2026-12-12, branch `phase/3-launch-polish`)

> **2026-12-12 redesign:** the app now uses the owner's aqua design (tokens + shared components + Home/Settings layout). Styling only. Not yet checked: dark mode on device, full Maestro suite, the owner's phone (Wi-Fi debugging was offline). Custom fonts (Inter / Plus Jakarta Sans) not added; Android system font is used.
- Owner decisions 2026-12-12: all five sync designs **approved** (now in `docs/architecture/sync/`); colours **on hold until the backend is done**; keep the old public `latest-apk` GitHub release until the app is ready; support email still to be chosen by the owner (needed only before publishing).
- Design 1 (identity) **done and verified on the owner's Samsung**: `packages/core/src/identity.ts` + 6 unit tests; `local_identity` table, `getLocalIdentity`/`linkLocalIdentity` in `localDb.ts`; ids resolved once in `refreshAll`; uploader resolves before sending and skips rows not owned by the session user; Settings banner when another account signs in. Maestro flow `.maestro/sync1_identity_link.yaml` passed on the phone against local Supabase. One deviation from the design is recorded in the design doc (second account: data stays visible, never uploaded).
- Design 2 in progress. Done: server migration 20261212000007 + DB test (committed 9678332); core upload order `packages/core/src/uploadOrder.ts` (5 tests); app queues groups/members/friends and their edits in the same exclusive transaction, local `version` columns, `toServerWrite` in `apps/mobile/src/data/serverRows.ts` (7 tests), parent-first `flushOutboxToSupabase`, one-time backfill per account, `claimLocalFriend` fix, account deletion clears the outbox.
- Design 2 done: invitation screens (code/link, email, accept/decline, join by code), conflict choice in Settings. Verified on the owner's phone: `.maestro/sync2_invitations.yaml` (run with `-e JOIN_EMAIL=<new address>`) and `sync1_identity_link.yaml` pass; server shows group, members, payers and the joiner in Sam's row.
- Designs 3, 4, 5 done and committed (a06288a, 49e5c51, 26e2eb2). On the owner's phone: sync1_identity_link and auth_link_expired pass; sync2_invitations passes through join, and a manual check showed the joined group downloads; its last steps (open group, names, "Last synced") were not re-run after the scroll fix in the test. Owner asked to stop re-running phone tests.
- Fixed from phone runs: download resume sent `id > ''` to a uuid column (every second download failed); sync requests during a run were dropped; server errors showed as [object Object].
- Next: Step 4 (Play Store, languages), then Step 3 (screens) after the colour decision.
- Step 4 (release) partly done: CI no longer publishes debug APKs; release signing fixed (the signingConfig line produced unsigned builds); release builds without an upload key now fail unless `-PallowDebugSignedRelease=true`; R8 keep rules for the capture module and ML Kit (receipt scan broke only in release builds). Release APK smoke-tested on the phone and emulator (launch, images, icons). Release plan draft `.dev/docs/release-plan.md` reviewed; its findings are not yet folded in.
- Paused: Home redesign on branch `phase/3-home-redesign-wip` (commit 8129111), not merged.
- Local testing setup: `apps/mobile/.env` (gitignored) points to the **hosted** project (checked 2026-12-22), so a debug build writes test data there; put the local address `http://127.0.0.1:54321` in `apps/mobile/.env.local`, which wins over `.env`; on the phone run `adb reverse tcp:54321 tcp:54321`. Debug builds embed the JS bundle, so no Metro is needed. Build one ABI for the phone with `-PreactNativeArchitectures=arm64-v8a` (four ABIs ran out of memory with the emulator open).
- Small polish noted for Step 3: signed in, group debts say "Sam pays <account name>" while the member list says "You".

## Earlier state (2026-12-11)
- Step 0 done: graphify map in `graphify-out/` (gitignored), earlier work committed, all checks green including `assembleDebug`.
- Step 1 (colours): spec `.dev/docs/color-roles.md` reviewed, preview `.dev/docs/color-preview.html`, **waiting for owner approval**. Electric aqua = #7DF9FF.
- Step 2 (backend/sync): attack test + RLS fix committed; share-token fix committed. Five designs in `.dev/docs/sync-*.md` reviewed, **waiting for owner approval**. Owner decided 2026-12-11: personal data stays local (D-b); people join groups only by accepting an invitation sent by link/code, email or phone number, with an optional verified phone on the account (D-a). Owner setup needed: email confirmation on + SMTP provider, SMS provider for phone.
- Known open security issue: `group_members_insert` / `group_members_update` are too loose (see sync-2 D-a). Fix ships with Design 2.
- Owner request for Step 3 (2026-12-11): replace Home's "Add expense" button with a round + button at the bottom right; tapping it lists the user's three most-used groups (existing `groupUsage` ranking in `App.tsx`) plus "Other". Use the existing `FloatingActionButton` from `packages/ui`.
- Next: owner approvals, then implement colours and designs 1 -> 5 in order; Steps 3 and 4 after.

# Handoff
- **Branch:** the phase 2 redesign branch (uncommitted working tree; see "Changed" below).
- **Done in this pass (verified: lint, typecheck, 45 unit tests, DB tests on embedded Postgres in both a plain and a Supabase-like setup):**
  - Play Store blockers: release signing from env/gradle properties (`plugins/withDiviTapCapture.js`), new icon/adaptive icon/splash, permissions cleanup and `allowBackup=false` (`app.json`), battery settings intent instead of the restricted permission, `expo-splash-screen` added, account deletion scrubs the auth identity, CI permissions narrowed, `release.yml` builds a signed `.aab`.
  - Backend: migration `20261208000005` (Data API grants for `divitap`, idempotency keys as TEXT, account deletion), `supabase/config.jsonc` exposes the `divitap` schema, sync errors classified (`classifySyncError`), signed-out and pre-sign-in entries no longer burn retries.
  - Design: new palette and radii in `design/tokens.json`, Home balance hero, Welcome screen logo (`Logo` component), sentence-case status labels, `docs/design/design-system.md` rewritten.
- **Human To-Do:** see `docs/operations/release.md` (create upload key, secrets, Pages, support email, Supabase dashboard settings). Run `npx expo prebuild --platform android --clean` before the next build. Install the new dependency with `npm install`. Look at every screen on a device: the redesign has not been seen rendered.
- **Known gaps (not fixed):** sign-in does not migrate `local-me` data to the real user id, groups/friends/members are never uploaded and nothing is pulled down (shared sync is one-way and ledger-only), password-reset deep link has no in-app handler, only `en` and `fr`, most screens use hardcoded English Title Case labels, list screens use `ScrollView`.
- **Exact Commands:** `npm run lint; npm run typecheck; npm run test` and `npm run test:db` (needs `psql`).

## Update 2026-12-14
- Branch `chore/repo-cleanup-audit`. Done: audit, archive move, license clarity, EAS preview channel, CI security/E2E workflows, error-report hook, `localDb` split.
- Also done: repository layer + ESLint rule, generated Supabase types (`npm run types:db`, linked project), design handoff scaffold, per-file inventory (`docs/archive/setup-2026-12/file-inventory.md`), env docs now say `apps/mobile/.env.local`.
- Fixed: amounts use each currency's decimals (JPY 0, KWD 3) in Android alerts, reports, CSV import and receipts; Android parser no longer reads `$1,234.56` as `$1.23` (new `MinorUnits.kt`). Verified: 101 JS tests, 9 Kotlin unit tests. Not yet tried on a phone.
- Next: create the real Ed25519 parser-config key pair (placeholder in `signedConfig.ts:36` and `SignedConfigManager.kt:21`); pick a crash vendor for `setErrorSink`; split `App.tsx` (1,081 lines); decide on `react-native-web`.
- Uncommitted and not mine: `gate.md`, `apps/mobile/package.json` (web deps + my license line), `package-lock.json`.

## Update 2026-12-17: database hardening (local DB tests pass)
- New `supabase/migrations/20261217000012_integrity_and_equal_rights.sql` + `supabase/tests/hardening_test.sql`. `npm run test:db` passes on local Supabase (all 8 files). Not yet pushed to the hosted project: `db push`, then `npm run types:db`. `member_names_test.sql` now expects the fallback name `Member` instead of the email prefix.
- Server-set `ledger_entries.received_at`; the client pulls on it (`supabaseClient.ts`, cursor `..._v2`). Idempotency keys are unique per author (`created_by, idempotency_key`); pulled rows of other authors are stored locally as `<author>:<key>`.
- `friend_user_id` can no longer be set by a client; `counterparty_user_id` must match the friend link. EDIT rows are amount-checked; edit/delete/dispute/comment must target an expense in the same group or friend link.
- Equal rights: no leader. Any member renames the group, sets `logo`, adds placeholders. Removing or leaving needs a zero balance in every currency (`member_is_settled`); coming back only by a new invitation (the old member row is reopened). 50 active members max.
- Also: name/size limits, invite block list (`block_inviter`), safe invite labels, share-link expiry, TRUNCATE blocked on ledger and audit log, RLS on `schema_health`, `is_group_member` no longer answers about other people.
- Not done: the UI to show "settle up first" on removal, a friend-claim flow (so 1:1 entries do not reach the friend yet), quota tables, auth Design 6, hashing `placeholder_email`.

### Audit follow-up 2026-12-17 (PR #1): accepted risks and open decisions
- **Eviction is by design:** any active member can remove any *settled* member (owner's rule); the removed person returns only through a new invitation. A hostile member can therefore evict settled people. Revisit if abuse appears (e.g. require a second member's approval).
- **Settlements need no confirmation:** a debtor can post a SETTLEMENT that zeroes their own balance and leave. Any member can DELETE it afterwards, but the debtor may already be out. Product decision open: confirm-by-receiver settlements.
- Only active members can pay/owe in a group entry, so editing an old expense that names a removed member must drop that member from the split. If an upload carries an unmapped alias such as `local-me`, the server now rejects it instead of storing it.
- Deleting an account leaves all groups at once (even with a balance) and frees the seat.
- The limits are now fully validated (migration 13). Production was checked read-only before the push: 2 groups, 13 ledger rows, no violators, no linked friends, so no forged legacy friend rows existed.
- Serialization uses one advisory lock per group on ledger inserts, removals and joins; fine at this scale.
- `received_at` is set at insert, not commit; the 2-minute pull overlap covers late commits.
- `'owner'` still exists in local data types and one test (display only).
- Tested: removal vs a concurrent expense (two sessions on local Postgres: the expense waited and was refused), anon-role calls. Not tested: a legitimate counterparty on a verified friend link (no claim flow exists).
- Migrations 12 and 13 are applied to the hosted project (2026-12-17); `database.types.ts` regenerated.
- Competitor name removed from code, UI strings, test ids and docs (2026-12-17). It remains only in git history and in an old remote branch name.

## Update 2026-12-17: HTML UI redesign (branch `feat/html-ui-redesign`, draft PR #11)
Done: tokens, fonts, Material icons, floating bottom bar, dark-only theme, Home screen. Todo (see `ui-redesign-checklist.md`): Add Expense, Groups, Group detail, Friends, Friend detail, Expense detail, Capture privacy screen, navigation wiring, Maestro run, APK. Home notes: `+ Alert` adds a local simulated card (id prefix `sim-`, never saved); Trash Delete/Clear all are device-local hides; Settings theme toggle has no effect (dark-only).
