# Changelog

All notable changes to DiviTap are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Google sign-in, profile names and pictures, and Manage Account.
- Rebuilt light and dark theme with a glass bottom bar and a live background.
- Itemized split, personal earnings, optional personal sync, recurring personal payments, budgets, and designed PDF and CSV reports.
- CSV import uploaded as one `import_batch`, so it arrives whole or not at all.
- Groups: photo, icon and colour, search and filters, charts, unarchive, disputes and corrections of payments.
- Friend codes that link a friend to their own account, and live updates for the open group (needs migration 22 on the server).
- A web page for read-only balance links (not published yet).
- Undo for deletes and item box actions, optional app lock, crash screen, and error reports that stay off without an address.
- Every screen translated in all eight languages.
- Repository documentation structure: root README, contributing guide, security policy, onboarding, architecture, operations, legal, reports, and archive.
- Per-area READMEs for the mobile app, core, UI, Supabase, scripts, tests, Maestro, and design.
- `npm run docs:check` to verify relative Markdown links.
- Generated Supabase types (`npm run types:db`) and a typed Supabase client.
- A repository module that screens use for data, enforced by an ESLint rule.
- Error reporting hook (`observability.ts`) with redaction; no vendor connected yet.
- Dependabot, CodeQL and a nightly Maestro E2E workflow.
- Design handoff guide and the `redesign-2027` prototype scaffold.

### Fixed

- Remote parser updates are refused until a real signing key exists.
- An edited expense keeps people who have left the group.
- Split errors are plain sentences instead of internal messages.

### Removed

- Unused code and images, and 48 MB of old screenshots (still in git history).

### Changed

- `App.tsx` and the four largest screens are split into smaller files; long lists draw as you scroll.
- The local database has numbered versions.

- Documentation moved from a flat `docs/` folder into audience-based folders.
- Documentation filenames normalized to lowercase kebab-case.
- `localDb.ts` split into domain modules under `src/data/local/`.
- Dual licensing (MIT or the proprietary license) clarified in `LICENSING.md`.
- The EAS `preview` profile uses its own channel and environment.
- Setup docs now point to `apps/mobile/.env.local`.

## [0.1.0] - 2026-12-12

### Added

- Local-first expense sharing: friends, groups, placeholder members, six split modes, balances, simplified debts, settle-up, comments, and disputes.
- Android payment capture: notification listener, parser, duplicate detection, refunds, Pending Inbox, and consent onboarding.
- Personal spaces: categories, monthly totals, month-end close, reimbursements, budgets, merchant rules, and on-device suggestions.
- Sync: append-only ledger, outbox, parent-first upload, pull sync, identity migration, and automatic sync.
- Imports and reporting: CSV import from other expense apps, recurring expenses, multi-currency rates, and read-only balance links.
- Privacy and account controls: in-app account deletion and export, privacy policy, terms, and Play Store declarations.
- iOS capture sources: App Intents, Shortcuts templates, Lock Screen widget, share-sheet import, and on-device receipt scanning.
- Localization in English, French, Spanish, Brazilian Portuguese, German, Indonesian, Hindi and Arabic (right-to-left).

### Notes

- This is an internal pre-release build. It has not been published to Google Play.
- The phase-by-phase history is in [`docs/engineering/progress-log.md`](docs/engineering/progress-log.md).
- The current state is in [`docs/engineering/handoff.md`](docs/engineering/handoff.md).
