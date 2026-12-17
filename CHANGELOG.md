# Changelog

All notable changes to DiviTap are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Repository documentation structure: root README, contributing guide, security policy, onboarding, architecture, operations, legal, reports, and archive.
- Per-area READMEs for the mobile app, core, UI, Supabase, scripts, tests, Maestro, and design.
- `npm run docs:check` to verify relative Markdown links.
- Generated Supabase types (`npm run types:db`) and a typed Supabase client.
- A repository module that screens use for data, enforced by an ESLint rule.
- Error reporting hook (`observability.ts`) with redaction; no vendor connected yet.
- Dependabot, CodeQL and a nightly Maestro E2E workflow.
- Design handoff guide and the `redesign-2027` prototype scaffold.

### Changed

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
