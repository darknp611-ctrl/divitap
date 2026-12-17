# Glossary

The words DiviTap uses in code, designs, and conversations.

| Term | Meaning |
|---|---|
| **Capture** | A payment read from an approved notification or an iOS capture source, before the user confirms it. |
| **Pending Inbox** | The on-device list of unconfirmed captures. Nothing here is shared. |
| **Confirmation** | The user action that turns a capture into a ledger entry. No shared debt exists before this. |
| **Ledger** | The append-only record of expenses, settlements, and adjustments. |
| **Append-only** | Existing records are never edited or deleted. A correction is a new record. |
| **Minor units** | Money stored as an integer in the currency's smallest unit, for example 1450 = $14.50. |
| **ISO currency code** | The three-letter currency identifier, for example `USD`, `EUR`, or `GBP`. |
| **Split** | How one expense is divided between people: equal, exact amounts, percentages, shares, and so on. |
| **Share** | One person's portion of an expense. |
| **Balance** | The net amount one person owes or is owed in a group or friendship. |
| **Simplified debts** | A smaller set of transfers that settles the same balances between people. |
| **Settle-up** | A payment that reduces a balance without creating a new shared expense. |
| **Outbox** | The local queue of records waiting to upload to Supabase. |
| **Pull sync** | Downloading other members' entries from Supabase to this device. |
| **Parent-first upload** | Uploading groups, members, and friends before the ledger rows that reference them. |
| **RLS** | Row Level Security in Postgres. It restricts which rows a user can read or write. |
| **Anon key** | The public Supabase key shipped in the app. It is safe only because RLS protects the data. |
| **Service-role key** | The privileged Supabase key. It bypasses RLS and must never ship in the app. |
| **Local-first** | The app works from the on-device database first and syncs when it can. |
| **Snapshot** | A dated report or state document. It describes a moment, not the current system. |
| **Handoff** | The living document that says what is done, in progress, broken, and next. |

## Naming rules

- Code uses `amountMinor` for integer money and `currency` for the ISO code.
- Docs say "capture" for the pre-confirmation object and "expense" for a confirmed ledger entry.
- A "transaction" is a bank or wallet event; a "ledger entry" is DiviTap's record.
