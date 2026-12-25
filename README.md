# DiviTap

> Free expense sharing that captures payments automatically.

[![CI](https://github.com/darknp611-ctrl/divitap/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/darknp611-ctrl/divitap/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/platform-Android%20first-3DDC84)
![Data](https://img.shields.io/badge/data-local--first-0A7EA4)

DiviTap is an expense-sharing app with one important difference: on Android it can read payment notifications from wallets you approve, suggest the expense, and add it to your ledger only after you confirm. The app is local-first, the ledger is append-only, and raw notification text never leaves the device.

The project is an internal pre-release build. Android is the primary target; iOS capture sources exist but still need a macOS/Xcode build and a physical iPhone verification.

## Why DiviTap

- **Less typing.** Capture a payment from a notification instead of re-entering it later.
- **Private by design.** Unconfirmed captures stay on the phone. Raw notification text is discarded after parsing.
- **Honest money.** Amounts are integer minor units plus an ISO currency code. No floating point.
- **Trustworthy history.** The ledger is append-only: edits and deletes are new records, never overwrites.
- **No surprise debts.** A capture never creates a shared debt without confirmation.

## What it does today

- Groups and friends: six ways to split, itemized bills, balances in several currencies, settle up, disputes, comments, group photo and colour.
- Friends can link their own account with a code, so 1:1 expenses reach both people.
- Personal: profiles, earnings and expenses, recurring payments, budgets, PDF and CSV reports.
- Import a CSV file from another app as one step that can be undone as a whole if it fails.
- Google or email sign-in, profile pictures with a choice of who sees them, optional app lock, Undo for deletes.
- Light and dark theme and eight languages, including Arabic.

## Repository map

| Path | What lives there |
|---|---|
| `apps/mobile/` | React Native app, screens, local database, Android capture module |
| `packages/core/` | Pure TypeScript: money, splits, ledger, sync, parsing, reports |
| `packages/ui/` | Design tokens and shared React Native components |
| `supabase/` | Postgres migrations, RLS policies, and database tests |
| `design/` | Token source, brand assets, store artwork, asset generator |
| `.maestro/` | End-to-end flows for the Android emulator |
| `site/` | The public invite page and the balance link page |
| `scripts/` | Token build, E2E runner, emulator, database and setup checks |
| `tests/fixtures/` | Sanitized notification corpus used by parser tests |
| `docs/` | Product, architecture, engineering, operations, legal, reports |
| `.agents/` | Workflow commands for AI coding sessions |

## Tech stack

- React Native + TypeScript (Expo prebuild)
- Kotlin native module for Android notification capture
- SQLite with SQLCipher, local-first
- Supabase: Postgres, Auth, Row Level Security
- Vitest + fast-check for unit and property tests
- Maestro for Android E2E flows
- GitHub Actions for CI and signed release bundles

## Quick start

Prerequisites: Node.js 22+, npm, JDK 17, Android Studio with an emulator, Docker Desktop for local Supabase, and the Android SDK on `PATH`.

```bash
npm ci
Copy-Item .env.example apps/mobile/.env.local   # PowerShell; use cp on macOS/Linux
npx supabase start                  # needs Docker
npm run design:build
npm run lint
npm run typecheck
npm test
```

Run the app:

```bash
cd apps/mobile
npm start          # Expo dev client
# or
npm run android    # build and install on the Android emulator
```

Full setup, including local Supabase keys and the `divitap_test` emulator, is in [`docs/onboarding/local-setup.md`](docs/onboarding/local-setup.md).

## Common commands

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint across the repository |
| `npm run typecheck` | TypeScript for every workspace |
| `npm test` | Unit and property tests |
| `npm run test:db` | Apply migrations and run database tests |
| `npm run design:build` | Regenerate `packages/ui/src/theme/tokens.ts` |
| `npm run docs:check` | Verify relative Markdown links |
| `powershell -File scripts/e2e.ps1` | Run Maestro flows on the Android emulator |
| `powershell -File scripts/verify-setup.ps1` | Check local Android/Java tooling |

## Documentation

Start at [`docs/README.md`](docs/README.md). It is organized by audience:

- Product: [`docs/product/spec.md`](docs/product/spec.md), [`docs/product/roadmap.md`](docs/product/roadmap.md)
- Onboarding: [`docs/onboarding/`](docs/onboarding/)
- Architecture: [`docs/architecture/README.md`](docs/architecture/README.md)
- Engineering: [`docs/engineering/handoff.md`](docs/engineering/handoff.md)
- Release and CI: [`docs/operations/`](docs/operations/)
- Legal: [`docs/legal/`](docs/legal/)
- Historical reports: [`docs/reports/`](docs/reports/)
- Archive: [`docs/archive/`](docs/archive/)

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request. The short version:

1. Branch from `main`.
2. Keep changes small and focused.
3. Add or update tests alongside the change.
4. Run lint, typecheck, and tests.
5. Update the relevant documentation.
6. Use Conventional Commits.

AI coding sessions should also read [`AGENTS.md`](AGENTS.md).

## Security

Do not open a public issue for a security problem. See [`SECURITY.md`](SECURITY.md). Never commit secrets; the app only ships the Supabase anon key.

## License

DiviTap is dual-licensed. See [`LICENSING.md`](LICENSING.md), [`LICENSE`](LICENSE), and [`LICENSE-MIT`](LICENSE-MIT). Third-party notices are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
