# Changelog

All notable changes to DiviTap are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Repository documentation structure: root README, contributing guide, security policy, onboarding, architecture, operations, legal, reports, and archive.
- Per-area READMEs for the mobile app, core, UI, Supabase, scripts, tests, Maestro, and design.
- `npm run docs:check` to verify relative Markdown links.

### Changed

- Documentation moved from a flat `docs/` folder into audience-based folders.
- Documentation filenames normalized to lowercase kebab-case.

## [0.1.0] - 2026-12-12

### Added

- Local-first expense sharing: friends, groups, placeholder members, six split modes, balances, simplified debts, settle-up, comments, and disputes.
- Android payment capture: notification listener, parser, duplicate detection, refunds, Pending Inbox, and consent onboarding.
- Personal spaces: categories, monthly totals, month-end close, reimbursements, budgets, merchant rules, and on-device suggestions.
- Sync: append-only ledger, outbox, parent-first upload, pull sync, identity migration, and automatic sync.
- Imports and reporting: Splitwise CSV import, recurring expenses, multi-currency rates, and read-only balance links.
- Privacy and account controls: in-app account deletion and export, privacy policy, terms, and Play Store declarations.
- iOS capture sources: App Intents, Shortcuts templates, Lock Screen widget, share-sheet import, and on-device receipt scanning.
- English and French localization.

### Notes

- This is an internal pre-release build. It has not been published to Google Play.
- The phase-by-phase history is in [`docs/engineering/progress-log.md`](docs/engineering/progress-log.md).
- The current state is in [`docs/engineering/handoff.md`](docs/engineering/handoff.md).
