> **DRAFT — NOT LEGAL ADVICE — LAWYER REVIEW REQUIRED BEFORE SHIPPING**

> **Localize per your jurisdiction.** This is a generic single-country template. Wording, notice periods, age limits, consumer rights and required clauses vary by country and must be adapted by counsel.

**Governing law:** [GOVERNING LAW: TO BE CHOSEN]

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-20 | First draft (workstream W7) |

Placeholders: [COMPANY NAME], [CONTACT EMAIL], [COMPANY ADDRESS], [EFFECTIVE DATE]. Anything marked "to be confirmed by counsel" is not a legal conclusion.

# DiviTap Privacy Policy (draft)

Related: the existing [privacy-policy.md](privacy-policy.md) is the current published text. This draft restructures it for counsel and adds controller details, legal bases and retention. Reconcile the two before publishing.

## 1. Who is responsible
[COMPANY NAME] ([COMPANY ADDRESS], [CONTACT EMAIL]) decides how your data is used. Data protection contact: [DPO OR PRIVACY CONTACT, if required, to be confirmed by counsel].

## 2. What stays on your device
- Personal spaces and entries, unless you turn on personal sync (off by default). Budgets always.
- The Pending Inbox of captures you have not confirmed.
- Your local database, which is encrypted with a key held in the Android Keystore.

## 3. Payment capture
Capture is opt-in. We read notifications only from apps you choose. Raw notification text is discarded after parsing and is never stored or uploaded. Only parsed fields (amount, merchant, date, card last 4 digits) are kept. No bank credentials are ever requested or stored.

## 4. What is sent to our servers when you sign in
| Data | Why | Who sees it |
|---|---|---|
| Email address | Sign-in and account | Only you and us |
| Display name | Show you to group members | Your group members and friends |
| Groups, members, friends | Run shared features | Members of that group |
| Confirmed shared expenses and settlements (integer minor units plus currency) | Shared balances | Members of that group or friend |
| Personal spaces and entries, only while you have personal sync turned on (off by default) | Private copy for your other devices | Only you and us; deleted when you turn it off |
| Consent records, preferences | Remember your choices | You and us |
| Invitation email addresses you enter | Deliver the invitation | Deleted on answer or within a day of expiry, per the current policy; to be confirmed against the live system |
| Audit log | Keep history trustworthy | Group members for shared records |

Not sent: personal spaces and entries while personal sync is off, budgets, unconfirmed captures, raw notification text, contacts, location.

## 5. Services and third parties
- Backend hosting, database and sign-in: Supabase [PROVIDER REGION, to be filled in].
- Receipt scan: Google ML Kit on your device. The image is not uploaded. ML Kit may send Google anonymous usage data (check Google's current disclosure before shipping).
- Exchange rates: when you tap the refresh button, the app calls a public rates service. Only two currency codes are sent. [RATES PROVIDER NAME] is to be confirmed.
- Crash reporting: planned (Sentry), with personal data scrubbed and an opt-in consent screen. Not active today. Update this section when it ships.
- Advertising: no ad SDK is installed. We do not sell your data.

## 6. Legal bases (if GDPR/UK GDPR applies)
Contract (running your account and groups), consent (capture, crash reports), legitimate interests (security, abuse limits). Mapping to be confirmed by counsel.

## 7. Retention
Account data is kept while your account exists. After deletion, private data is removed and shared records are anonymised to "Deleted user". Backup retention: [BACKUP PERIOD]. Ledger entries are append-only, so shared history is kept in anonymised form.

## 8. Your rights
Access, export, correction, deletion, objection, withdrawal of consent, complaint to a regulator. Use Settings > Privacy & Data in the app or write to [CONTACT EMAIL]. Deleting without the app: see [delete-account.md](delete-account.md).

## 9. Children
Not intended for people under [MINIMUM AGE]. To be confirmed by counsel.

## 10. International transfers
Data may be processed outside your country. Safeguards: to be confirmed by counsel.

## 11. Security
TLS in transit, row-level security on the server, encrypted local database, signed parser updates. No system is perfectly secure.

## 12. Changes
We will update this page and tell you in the app about material changes. Effective date: [EFFECTIVE DATE].
