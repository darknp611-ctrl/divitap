# DiviTap maturity assessment (2026-12-14)

Benchmark asked for: would this pass as the work of an engineering org with about 20 years of experience?

## Verdict

**No, not yet, and that is the right answer for its age.** It is a well-organized early-stage product with unusually good foundations (pure domain core, RLS with attack tests, append-only ledger, signed capture config, docs verified in CI). It lacks the operational layer a veteran org would have taken for granted: crash reporting, security scanning, automated releases and migrations, E2E in CI, generated DB types. And it has four monolith files and one 1,000-line component that every future change has to pass through. Age is not maturity, but the missing layer is what 20 years of incidents normally produce.

## Scores (1 = absent, 5 = what a veteran org would ship)

| Dimension | Score | Evidence |
|---|---|---|
| Architecture and layering | 3 | Clean package split (core / ui / app / supabase); core has 0 React imports. But `App.tsx` is a 1,167-line orchestrator with one component of about 1,000 lines, and 3 UI files call `supabaseClient` directly |
| Data layer | 3 | Local-first SQLCipher + outbox + sync runner with 4 test files, append-only ledger. But `localDb.ts` is 1,760 lines, 62 exports, 15 tables and migrations in one file; no repository interface |
| Type safety | 4 | Strict TS, typecheck and lint clean, 1 `any` in the whole tree. Minus one: no generated Supabase types (`localDb.ts` is the only file mentioning `Database`) |
| Testing | 3 | 97 tests / 21 files, all pass; 13 files on core logic including property tests; WCAG contrast tests; 6 SQL security suites (728 lines). But 0 unit tests on 15 screens, 18 Maestro flows not in CI, and I could not run the DB tests here |
| Security | 3.5 | RLS on 16 of 18 tables, all 20 SECURITY DEFINER functions set `search_path`, second-user-attack test, SQLCipher, no tracked secrets, no service-role key in the app. Missing: CodeQL, Dependabot/Renovate, secret scanning config in the repo |
| CI / release | 3 | CI runs lint, docs, typecheck, unit tests, DB tests against Postgres 17, builds a debug APK artifact. Release is manual `workflow_dispatch`; no migration deploy; no E2E; EAS preview profile aliased to production |
| Observability | 1 | No Sentry, Crashlytics or analytics in any package.json or app.json; one `console.error` in the whole app |
| Documentation | 4 | 61 doc files, 183 relative links checked in CI, architecture notes for sync, dated frozen reports, handoff file, onboarding. Minus: overlap across reports, dual license text |
| Repo hygiene | 3.5 | Tracked tree is clean (279 files, no stray HTML/Java). Minus: 87 MB untracked `_attic/`, dirty working tree, dual license |
| Native / bridge quality | 4 | Kotlin parser in a pure `core/` package with unit tests and an instrumentation test, Ed25519-verified remote config, typed TS bridge, no Supabase keys in native code |

## Strengths, verified

| Docx claim | Status | Evidence |
|---|---|---|
| Clear boundaries: app, core, UI, backend | CONFIRMED | workspaces `apps/*`, `packages/*`, `supabase/`; import graph shows no upward imports from core or ui |
| No React imports in `packages/core` | CONFIRMED | grep: 0 matches for react / react-native / expo |
| Design tokens instead of hardcoded colors | CONFIRMED with one exception | 0 hex literals in app/ui source outside generated `tokens.ts`; `#40D8EC` x3 in `app.json` |
| RLS policies with database tests | CONFIRMED statically, NOT EXECUTED | 16 RLS enables, 6 SQL suites; Docker daemon was stopped |
| Append-only ledger and local-first sync | CONFIRMED in structure | `packages/core/src/ledger.ts`, `sync.ts`, outbox in localDb, tests `sync`, `uploadOrder`, `pull`, `offlineSync`; I did not audit the semantics line by line |
| CI, architecture diagrams, dated reports | CONFIRMED | `ci.yml`, `docs/architecture/sync/*`, `docs/reports/README.md` |
| 97 tests across 21 files | CONFIRMED | `vitest run`: 21 passed, 97 passed |

## Claimed gaps, with numbers

| Docx claim | Status | Current numbers and evidence |
|---|---|---|
| `App.tsx` 1,167 lines / 41 KB | CONFIRMED | 1,167 lines, 42,503 bytes (41.5 KiB). Mixes: session/auth, deep links, sync runner, capture refresh, 40 localDb calls, navigation state, settings handlers |
| `localDb.ts` 58 KB | CONFIRMED | 1,760 lines, 59,897 bytes (58.5 KiB). Mixes: schema DDL, migrations, CRUD for about 12 domains, outbox, settings |
| `GroupsScreen.tsx` 55 KB | CONFIRMED | 1,321 lines, 56,790 bytes. Mixes: list, detail, member management, mode switching, invites, local components |
| `HomeScreen.tsx` 46 KB | CONFIRMED | 1,320 lines, 47,284 bytes. Mixes: balances, capture inbox, sample-data builders, error/offline simulation |
| Other large files | NEW | `AddExpenseScreen` 41 KB, `i18n/index.ts` 32 KB, `AuthScreen` 25 KB |
| Screens call `localDb` directly | **REFUTED as stated** | Screens import only **types** from localDb (GroupInvites, FriendsScreen, GroupsScreen, PersonalSpacesScreen, serverRows). All runtime calls are in `App.tsx`, which passes data down as props |
| (the real bypass) | NEW | `AuthScreen` (6 functions), `SetPasswordScreen` (`updatePassword`) and `components/GroupInvites` (5 functions incl. `flushOutboxToSupabase`) call `supabaseClient` directly, skipping the data layer. `App.tsx` also holds 3 `.from()/.rpc()` calls. No screen touches SQLite or the outbox directly |
| No generated Supabase TS types | CONFIRMED | no `database.types` file; `supabaseClient.ts` is hand-typed |
| 15 screens, thin tests | CONFIRMED | 15 files in `screens/`; 0 unit tests; coverage is 18 Maestro YAML flows run only locally |
| No crash reporting / analytics | CONFIRMED | no such dependency anywhere |
| Maestro not in CI | CONFIRMED | `ci.yml` has no Maestro step |
| Manual release and production migrations | CONFIRMED | `release.yml` is `workflow_dispatch` only; no step applies migrations |
| No Dependabot / Renovate / CodeQL | CONFIRMED for files in the repo | `.github/` has no `dependabot.yml` and no CodeQL workflow. GitHub-side secret scanning cannot be verified from the repo |
| No feature flags / staged rollout | PARTIAL (inferred) | no flag library; `HomeScreen` has an in-app sample mode, which is a demo switch, not a rollout flag. EAS channels exist but preview is mapped to production |
| No `services/` or `supabase/functions/` | CONFIRMED | neither folder exists; fine unless a server-side secret, webhook or email need appears |

## Data flow check

Intended: Screen -> `apps/mobile/src/data/` -> `supabase/`.
Observed: Screens -> props from `App.tsx` -> `localDb` / `supabaseClient` / `syncRunner` -> Supabase. The UI never reaches SQLite, which is good. Bypasses: `AuthScreen`, `SetPasswordScreen`, `GroupInvites` -> `supabaseClient` (auth and invitation RPCs); `App.tsx` -> `.from()/.rpc()` x3. `supabaseClient.ts` also imports types from `localDb.ts`, so the data layer is not yet layered inside itself. No recommendation for a separate backend service.

## Prioritized suggestions (recommendations only; nothing implemented)

| Pri | Effort | Action | Unblocks |
|---|---|---|---|
| P0 | S | Decide the license (one, not two) | any external contributor, store listing |
| P0 | S | Give the EAS `preview` profile its own channel and environment | safe test builds |
| P0 | S | Add `_attic/` to `.gitignore`; execute the approved move plan | clean `git status` |
| P0 | S | Start Docker and run `npm run test:db`; record the result | verifies the RLS claim |
| P1 | S | Add `dependabot.yml`, CodeQL workflow, enable GitHub secret scanning | supply-chain and code security |
| P1 | M | Crash reporting with PII scrubbing (no raw notification text, per AGENTS.md); replace the lone `console.error` | any production incident response |
| P1 | M | Generate Supabase types (`supabase gen types`) and use them in `supabaseClient.ts` | app/database drift |
| P1 | M | Split `localDb.ts` by domain (schema+migrations, groups, ledger, captures, outbox, settings) | repository layer, redesign |
| P1 | M | Split `App.tsx`: session/auth hook, sync hook, capture hook, navigation | redesign without inheriting the tangle |
| P1 | M | Add a repository interface; route the 3 direct-`supabaseClient` UI files through it | testable screens, one place for the backend contract |
| P2 | M | Run Maestro on an Android emulator job in CI (nightly first) | regression safety on 15 screens |
| P2 | M | Component tests for the 4 largest screens | safe refactors |
| P2 | S | Production migration deploy workflow with manual approval | repeatable releases |
| P2 | M | Staged rollout via Play tracks / EAS channels, then a minimal flag mechanism | safer releases |
| P2 | S | Move sample/simulate code out of `HomeScreen` or gate it on `__DEV__` | shipping clean |
| P2 | S | Pre-redesign handoff format: prototypes in `docs/design/prototypes/`, tokens in `design/tokens.json`, one contract per screen (Reads / Actions / States / Permissions / Offline) | designer-to-app handoff |
| P2 | S | No separate backend service yet; add Edge Functions only when secrets, webhooks, email or payment callbacks appear | avoids premature services |

## Limits of this assessment

- I read the structure, counts and selected files. I did not review every line of 12,000+ lines of screen code or every migration, so ratings for those areas rest on counts and grep, not a line audit.
- The DB test suites and Maestro flows were not executed in this pass.
- Graphify was not run; the import graph is a regex scan.
