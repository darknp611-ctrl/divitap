# DiviTap spec (condensed)
## Core sharing
Friends, groups (any size; editable members; archive/leave), expenses with payer(s) and participants. Splits: equal, exact, percent, shares, adjustment, manual itemized. Balances per friend and group, simplified debts, partial and full record-only settlements (no real money movement), recurring expenses, comments, dispute flag, activity feed, audit log. No limits on expenses, groups or members; no premium tier. Placeholder members for people without accounts (claimable later). Friends and groups are separate concepts sharing one balance engine.
## Capture (Android first)
Kotlin NotificationListenerService that works headless (when React Native is not running). User-chosen allowlist of wallet/bank apps only; everything else dropped in memory. Parser with remotely updatable, SIGNED templates; confidence score; ignore promos, OTPs, declined payments. Dedup via fingerprint (card last4, amount, currency, normalized merchant, time window); pending updates to posted. Refunds link to originals. Quick actions (max 3): Personal, Share with last group, Choose (opens app). Items go to an on-device Pending Inbox; daily-digest option. Two state machines: capture status (detected, pending, posted, reversed, refunded) and user decision (unreviewed, shared, personal, ignored). Suggestions only; confirm before any shared expense.
## Personal spaces
Private spaces with categories and monthly totals. Personal total = personal expenses + the user's share of shared expenses. Month closing adds a closing record; only uncleared reimbursable/awaiting-payment items carry forward; history is never erased. Reimbursement status tracking. Local month-end reminders.
## Data and sync
SQLite on device is source of truth. Outbox sync with client UUIDs, version numbers, conflict prompt. Postgres with row-level security; UPDATE/DELETE revoked on ledger tables. Each expense stores original amount, currency and locked exchange rate. Account deletion removes private data and anonymizes shared records ("Deleted user").
## Privacy and security
Encrypted local DB (key in Android Keystore), TLS, RLS tests, no ad/analytics SDKs on financial screens, export and delete-my-account, consent records, signed remote parser config.
## Out of scope for v1
Bank feeds, AI line-item receipt extraction, moving real money, web app, iOS build.
