# Juvaru Privacy Policy

**Effective Date:** December 8, 2026

Juvaru is a free, privacy-first personal and shared expense app built on a local-first architecture.

## 1. Payment Notification Capture (Android)
- **Explicit Opt-In:** Notification reading is disabled by default and requires your explicit in-app consent and Android Notification Access permission.
- **Strict Allowlist:** Juvaru reads notifications **only** from payment, wallet, or banking apps you choose in Settings. Notifications from all other apps (messages, email, social media, etc.) are dropped immediately in memory.
- **Zero Raw Text Storage:** When an allowlisted payment notification arrives, Juvaru parses structured fields on your device (amount in integer minor units, currency, merchant name, card last 4 digits, timestamp, and a one-way fingerprint hash). **The raw notification text is discarded immediately in memory and is never saved to disk or uploaded.**
- **Private Until Confirmed:** Unconfirmed captures stay strictly on your device in the Pending Inbox. A captured payment never creates a shared debt unless you explicitly confirm and share it.
- **Signed Parser Updates:** Any remote parser template updates are verified on-device with an Ed25519 cryptographic signature and monotonic version check before use.

## 2. Data Storage & Encryption
- **On-Device Database:** Your local database is encrypted using SQLCipher with a random 256-bit key stored in the Android Keystore (`EncryptedSharedPreferences` / Keystore-backed SecureStore).
- **Cloud Sync (Optional):** If you sign in with an account, shared ledgers and synced personal spaces are transmitted over TLS to Supabase Postgres protected by Row-Level Security (RLS). Shared ledger tables are append-only (`INSERT`-only for authenticated participants) so edit/delete history remains auditable.
- **Read-Only Balance Links:** If you generate a read-only balance share link for a group, only the group title, currency, and simplified settlement summary (`from`, `to`, `amount`) are included — never raw notifications or private personal spaces.

## 3. No Ads, No Tracking SDKs
- Juvaru contains **no third-party advertising SDKs, behavioral analytics SDKs, or cross-app trackers**.

## 4. Your Controls: Export & Account Deletion
- **Export:** You can export all local data (groups, friends, ledger history, personal spaces, budgets, recurring rules, merchant rules, balance links, and consent records) as JSON at any time in **Settings -> Privacy & Data**.
- **Delete & Anonymize:** You can delete your private data at any time in **Settings -> Privacy & Data**. Deleting your account permanently removes your private personal spaces, entries, budgets, merchant rules, balance links, and consent records, replaces your sign-in email with a placeholder, removes your password and active sessions so the account can no longer be used, and anonymizes your display name in shared ledgers to `"Deleted user"`. Expenses you shared with other people stay in their group history (with your name anonymized) so their balances remain correct.
- **Request deletion without the app:** see [Delete your account](DELETE_ACCOUNT.md).

## 5. Contact
For privacy questions or data requests, email **[SUPPORT EMAIL: fill in before publishing]**.
