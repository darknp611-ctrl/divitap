# DiviTap file-by-file audit (2026-12-14)

Branch `chore/repo-cleanup-audit`. Read-only pass: nothing was moved or deleted.
Backup: `E:\Backups\DiviTap-2026-12-14` plus `E:\Backups\DiviTap-2026-12-14-manifest.sha256` (2,131 files with hashes; `node_modules` excluded, `.git` copied).

**How to read this.** Groups are rows because many files do one job. "Opened" means I read the file in this pass; "sampled" means I read the head, structure or grep output; "inferred" means from names, configs or counts only.
**Entry points traced:** `apps/mobile/index.ts` -> `App.tsx`; `app.json`; `eas.json`; `metro.config.js`; `plugins/withDiviTapCapture.js`; workspaces in root `package.json`; `supabase/config.jsonc` + migrations.
**Graph method:** Graphify was NOT run in this pass (it is an LLM-driven skill; I used a regex import scan instead). Output: `import-graph.json`, 107 TS/JS files, 454 edges, 0 unresolved. It finds no orphan source file: the only unreferenced files are entry points, configs and tests. An older graphify map exists in `_attic/generated/graphify-out` and is stale.

## Baseline (before any change)

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | pass |
| `npm test` | pass: 21 files, 97 tests |
| `npm run docs:check` | pass: 61 files, 183 links |
| Metro bundle (`expo export --platform android`) | pass: 3,065 modules, 5.8 MB Hermes bundle |
| `npm run test:db` | **NOT RUN**: Docker CLI is installed but the Docker Desktop daemon is stopped |
| Working tree | dirty before I started (see "Uncommitted changes") |

## Tracked files (279)

| Path | What it does | If removed | Needed? | Verdict | Evidence |
|---|---|---|---|---|---|
| `package.json`, `package-lock.json` | Workspace root, scripts, dev tooling, lockfile | Nothing installs or runs | needed to build | KEEP (see uncommitted changes) | root of every script; `npm ci` in CI |
| `eslint.config.mjs`, `.editorconfig`, `.gitignore`, `.env.example` | Lint rules, editor defaults, ignore rules, env template (names only) | Lint/CI break; secrets could leak | needed to build | KEEP | `npm run lint`; `.env.example` holds 3 names, no values |
| `apps/mobile/index.ts`, `App.tsx` | App entry and the whole app shell (1,167 lines) | App does not start | needed to run | KEEP | `main` in apps/mobile/package.json |
| `apps/mobile/app.json`, `tsconfig.json`, `metro.config.js`, `package.json` | Expo/TS/Metro config | No build | needed to build | KEEP | |
| `apps/mobile/eas.json` | EAS build profiles | No cloud builds | needed to build | **REVIEW** | preview profile uses the `production` channel and environment |
| `apps/mobile/plugins/withDiviTapCapture.js` (319 lines) | Expo config plugin wiring the Kotlin module into prebuild | Capture breaks after prebuild | needed to build | KEEP | listed in app.json plugins |
| `apps/mobile/assets/*` (7 png) | Icon, adaptive icons, splash, favicon | Store/launcher art missing | needed to build | KEEP | app.json. `splash-icon` = `splash-icon-dark` and `android-icon-foreground` = `android-icon-monochrome` (identical hashes) |
| `apps/mobile/src/screens/*` (15) | One file per screen | That screen disappears | needed to run | KEEP | imported by App.tsx |
| `apps/mobile/src/components/*` (5) | App-specific components | Screens fail to compile | needed to run | KEEP | import graph |
| `apps/mobile/src/data/*` (5) + `__tests__` (4) | `localDb.ts` (1,760 lines, 62 exported functions, 15 CREATE TABLE), `supabaseClient.ts`, `syncRunner.ts`, `serverRows.ts`, keystore, tests | No storage or sync | needed to run | KEEP | App.tsx imports ~40 functions from localDb |
| `apps/mobile/src/i18n/*` (index, 6 locales, test) | Strings in 7 languages, RTL handling | UI text fails | needed to run | KEEP | 27 importers of `i18n/index.ts` |
| `apps/mobile/src/native/`, `types/`, `utils/` (+ test) | Typed JS bridge to Kotlin, nav types, money formatting | Capture bridge breaks | needed to run | KEEP | 12 importers of formatting.ts |
| `apps/mobile/modules/divitap-capture/android/**` (20 Kotlin/XML files) | Notification listener, parser, Ed25519 signed-config check, boot receiver, notification layouts, unit + instrumentation tests | Android auto-capture, the core feature, is gone | needed to run | KEEP | expo-module.config.json; plugin; no Java files |
| `apps/mobile/modules/divitap-capture/ios/**` (7 Swift/podspec) | iOS capture, widget, intents, share extension (Phase 3) | iOS build loses capture; Android unaffected | reference only for now | KEEP | Android-first per AGENTS.md. Moving it would break autolinking |
| `packages/core/**` (20 src + 13 tests) | Money, splits, ledger, sync, capture, identity rules; pure TypeScript | All business logic gone | needed to run | KEEP | 28 importers; 0 react/react-native/expo imports (grep) |
| `packages/ui/**` (19 components, theme, 2 tests, 1 asset) | Shared components and generated tokens | UI gone | needed to run | KEEP | 22 importers; `tokens.ts` is generated |
| `design/tokens.json`, `generate-brand-assets.py`, `brand/*`, `store/*`, `README.md` | Token source, brand sources, Play Store art | Token build fails; store assets lost | needed to build / release | KEEP, never move | `scripts/build-tokens.mjs` reads tokens.json |
| `supabase/migrations/*.sql` (11) | Whole schema, RLS, RPCs | No backend | needed to run | KEEP | 18 tables, 16 with RLS (`auth.users` is Supabase's; `divitap.schema_health` has none, inferred benign); 20 SECURITY DEFINER functions, all with `set search_path` (regex scan) |
| `supabase/tests/*.sql` (6, 728 lines) | RLS, ledger, second-user-attack tests | Security regressions go undetected | needed to build | KEEP | run by `scripts/test-db.*` and CI. **Not executed here** |
| `supabase/config.jsonc`, `README.md` | Local Supabase config, onboarding | Local DB setup breaks | needed to build | KEEP | |
| `.github/workflows/ci.yml`, `release.yml` | CI (lint, docs, typecheck, tests, DB tests, debug APK) and manual signed AAB build | No CI/release | needed to build / release | KEEP | |
| `.github/CODEOWNERS`, `ISSUE_TEMPLATE/*`, `PULL_REQUEST_TEMPLATE.md` | Review routing, templates | Governance only | reference only | KEEP | |
| `.maestro/*.yaml` (20 incl. subflows, README) | E2E flows | No E2E | needed to build (test) | KEEP | run by `scripts/e2e.ps1`; **not in CI** |
| `scripts/*` (9) | Token build, docs link check, emulator/E2E/DB/setup helpers | Dev workflow breaks | needed to build | KEEP | package.json scripts; docs:check used by CI |
| `tests/fixtures/notifications/*` | Fake-notification corpus for parser tests | Parser accuracy unverifiable | needed to build (test) | KEEP | |
| `.agents/workflows/*` (3) | Agent slash-command definitions | Agent workflow loses commands | reference only | KEEP | AGENTS.md references them; `gate.md` has uncommitted edits |
| `AGENTS.md`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md` | Repo docs and agent rules | Onboarding gap | reference only | KEEP | |
| `LICENSE` | Proprietary license | Legal gap | reference only | KEEP | |
| `LICENSE-MIT`, `LICENSING.md` | MIT option and the "pick one by who you are" explainer | Ambiguity either way | reference only | **REVIEW** | two licenses on one repo is not enforceable as written; needs your decision |
| `THIRD_PARTY_NOTICES.md`, `docs/legal/third-party/expo-license.txt` | Third-party notice and Expo license text | Notice duty unmet | reference only | KEEP | already in the target location the brief names |
| `docs/product/*` (5), `architecture/**` (6), `engineering/*` (6), `operations/*` (6), `onboarding/*` (2), `legal/*` (5), `design/*` (3) | Spec, roadmap, sync design, handoff, release, setup, policy, design rules | Knowledge loss | reference only | KEEP | `docs:check` passes |
| `docs/design/wireframes.html` (31 KB) | Static wireframe | Reference lost | reference only | KEEP | no `fetch`, no Supabase, no external URLs (grep) |
| `docs/reports/*` (6 dated reports + README) | Frozen snapshots | History lost | reference only | KEEP, frozen | README: snapshots are not updated |
| `docs/archive/*` (README, `project-prompt.md` 72 KB, `prompt-creating-file.docx`) | Original briefs | History lost | reference only | KEEP (already archived) | project-prompt.md uses the old name "Juvaru" |

## Untracked files

| Path | What it does | If removed | Needed? | Verdict | Evidence |
|---|---|---|---|---|---|
| `_attic/previous-redesign-research/.dev` text files (9 md, 2 html, 5 txt, 4 yaml = 20) | Notes, specs, pilot mockup, Maestro scripts from the earlier rejected redesign; older copies of the sync docs | Research context lost | reference only | **MOVE** -> `docs/archive/previous-redesign-research/` | no tracked file references it; the 2 HTML files make no network calls |
| same folder, images (32 png, 2 jpg, 9.7 MB) | Baseline screenshots of the old UI | Visual history lost | reference only | **REVIEW** | committing 9.7 MB of PNG grows git history permanently |
| `_attic/generated/divitap-capture-build` (485 files, 4.1 MB) | Gradle output of the capture module (includes generated `BuildConfig.java`) | Regenerated by the next build | stray (build output) | **REVIEW** | regenerable; recommend ignoring |
| `_attic/generated/graphify-out` (87 files, 4.3 MB) | Earlier graphify map | Rebuilt by `/graphify` | stray (tool output) | **REVIEW** | |
| `_attic/generated/test-results` (83 files, 69 MB) | Old E2E run output | Regenerated | stray (test output) | **REVIEW** | `test-results/` is already in `.gitignore` at normal paths |
| `node_modules/`, `.git/`, `apps/mobile/android/` | Dependencies, history, generated native project | Reinstall / regenerate | not tracked | one summary row, not inspected | skipped per rules |

## Uncommitted changes that were already there

| File | Change | Verdict |
|---|---|---|
| `apps/mobile/package.json`, `package-lock.json` | adds `react-dom` 19.3.0 and `react-native-web` ^0.21.4 (+209 lock lines) | **REVIEW**: DiviTap is Android-first; this adds a web target (see questions) |
| `.agents/workflows/gate.md` | /gate asks emulator vs physical phone, adds "with a cable" | KEEP, yours to commit |

## Totals

| Verdict | Files |
|---|---|
| KEEP | 274 tracked |
| MOVE | 20 (untracked `_attic` text files) |
| ARCHIVE (new) | 0. The 3 files in `docs/archive/` are already archived |
| REVIEW | 5 tracked (LICENSE-MIT, LICENSING.md, eas.json, apps/mobile/package.json, package-lock.json) + 689 untracked in `_attic` (34 images, 655 generated) |

Tracked 279 + untracked `_attic` 709 = 988 files.
**Coverage caveat:** every file was classified, but I read in full only the files named in `content-review.md`. The rest are sampled or inferred.
