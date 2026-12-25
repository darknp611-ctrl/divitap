# DiviTap Privacy Policy

**Effective Date:** December 12, 2026

DiviTap is a free, privacy-first personal and shared expense app built on a local-first architecture.

## 1. Payment Notification Capture (Android)
- **Explicit Opt-In:** Notification reading is disabled by default and requires your explicit in-app consent and Android Notification Access permission.
- **Strict Allowlist:** DiviTap reads notifications **only** from payment, wallet, or banking apps you choose in Settings. Notifications from all other apps (messages, email, social media, etc.) are dropped immediately in memory.
- **Zero Raw Text Storage:** When an allowlisted payment notification arrives, DiviTap parses structured fields on your device (amount in integer minor units, currency, merchant name, card last 4 digits, timestamp, and a one-way fingerprint hash). **The raw notification text is discarded immediately in memory and is never saved to disk or uploaded.**
- **Private Until Confirmed:** Unconfirmed captures stay strictly on your device in the Pending Inbox. A captured payment never creates a shared debt unless you explicitly confirm and share it.
- **Signed Parser Updates:** Any remote parser template updates are verified on-device with an Ed25519 cryptographic signature and monotonic version check before use.

## 2. Data Storage & Encryption
- **On-Device Database:** Your local database is encrypted using SQLCipher with a random 256-bit key stored in the Android Keystore (Keystore-backed SecureStore).
- **Captured payments:** on Android, payments read from notifications wait in a separate database in DiviTap's private storage: amount, merchant, last four card digits and source app, never the message text. Other apps cannot open it and Android's own storage encryption protects it, but it does not have the extra SQLCipher layer.
- **Personal spending stays on your phone unless you choose otherwise:** personal spaces and their entries (expenses and earnings) are uploaded only if you sign in and turn on **Settings -> Account & Sync -> Sync personal entries**, which is off by default. The copy is sent over TLS, only your account can read it, and it is never part of a group, a friend's balance or a debt. Turning the setting off deletes the copy for all your devices; what is on your phone stays. Budgets are never uploaded.
- **Cloud Sync (Optional):** If you sign in, the groups, members, friends and shared expenses you create are sent over TLS to Supabase Postgres, protected by Row-Level Security (RLS). Shared ledger tables are append-only, so edit and delete history stays auditable.
- **Sign in with Google (optional):** if you choose it, Google handles the sign-in and gives us your name, email address, Google account number and the address of your Google picture. DiviTap does not show or copy that picture, and never sees your Google password. Google's own privacy policy covers what Google does.
- **Profile picture (optional):** a photo you choose is cropped and shrunk to at most 512x512 on your phone, which also removes its location and camera details, and is then stored in a private folder in your account. Premade pictures are part of the app; only your choice is stored.
- **Group photo (optional):** a photo you choose for a group is cropped and shrunk on your phone the same way, then stored in a private folder that only the group's active members can open. A group icon is part of the app; only the choice is stored.
- **Imported files:** a CSV file you import is read on your phone. The file itself is never uploaded; the people and expenses you import are treated like ones you typed in.
- **Read-Only Balance Links:** If you generate a read-only balance share link for a group, only the group title, currency, and simplified settlement summary (`from`, `to`, `amount`) are included — never raw notifications or personal spending. Creating the link again for the same group keeps the same address and updates the balances behind it. A link stops working after 30 days, and cannot be turned off in the app before that.
- **Exported files:** exporting a group writes its expenses, shares and balances to a CSV file on your phone and opens your phone's share menu. You choose where it goes; DiviTap does not send it anywhere.

## 3. What other people see
- **Group members** see the group's name, its photo or icon, its members' names, and its expenses and settlements. Your name in a group is the name you entered when you created your account, or the start of your email address if you did not enter one.
- **Linked friends:** if a friend and you link accounts with a friend code, the expenses and settlements between the two of you, and your names, are visible to both of you. Expenses you keep with an unlinked friend stay in your own account.
- **Your profile picture** is visible only to you unless you change **Who can see your picture** in your profile to your friends and groups, or to people you choose. You can stop sharing or remove it at any time. People who could see it stop getting it the next time their app syncs; we cannot take back a screenshot.
- **Invitations:** when you invite someone by email, their email address is stored on our server only to show them the invitation. It is deleted when they accept or decline, when you delete your account, or within a day after the invitation expires (14 days). A record that an invitation was sent, used only for daily sending limits, is deleted after 2 days. DiviTap never tells you whether an address has an account, and never reads your contacts.
- **Phone number (optional, not yet available):** a verified phone number would let people invite you by number. It is never shown to other members.

## 4. Services on your phone
- **Receipt scan** uses Google ML Kit text recognition, which runs on your phone; the receipt image is not uploaded. Per Google's ML Kit data disclosure, ML Kit may send Google anonymous device and performance information about its own use.
- **Exchange rates:** when you ask for today's rate, your phone asks `api.frankfurter.dev`. It receives the two currency codes and, like any website, your IP address. No amounts or names are sent.
- **Crash reports:** DiviTap includes the Sentry library, which stays off unless a release is built with a reporting address. If it is on, only the error type, a message with emails, numbers and links removed, and the place in the code are sent, never amounts, names or merchants. If you allow it in Android, Google Play shares anonymous crash and performance data (Android vitals) with us.
- **Premium purchases:** Google Play takes the payment; DiviTap never sees your card. Google gives us a purchase code, the plan and its end date, which our server stores with your account to unlock Premium. Google receives a one-way code made from your account, not your name or email from us. Deleting your data in DiviTap does not cancel a subscription: cancel it in Google Play.
- **App lock (optional):** Android checks your fingerprint, face or phone PIN and only tells DiviTap whether it matched. DiviTap never receives or stores them.

## 5. No Ads, No Tracking SDKs
- DiviTap contains **no third-party advertising SDKs, behavioral analytics SDKs, or cross-app trackers**.

## 6. Your Controls: Export & Account Deletion
- **Export:** You can export all local data (groups, friends, ledger history, personal spaces, budgets, recurring rules, merchant rules, balance links, and consent records) as JSON at any time in **Settings -> Privacy & Data**.
- **Delete & Anonymize:** You can delete your private data at any time in **Settings -> Privacy & Data**. Deleting your account permanently removes your private personal spaces, entries, budgets, merchant rules, balance links, consent records, profile picture and the invitations you sent, replaces your sign-in email with a placeholder, removes your password and active sessions so the account can no longer be used, and anonymizes your display name in shared ledgers to `"Deleted user"`. Expenses you shared with other people stay in their group history (with your name anonymized) so their balances remain correct. A photo you added to a group stays with the group, and any member can replace or remove it.
- **Request deletion without the app:** see [Delete your account](delete-account.md).

## 7. Contact
For privacy questions or data requests, email **[SUPPORT EMAIL: fill in before publishing]**.
