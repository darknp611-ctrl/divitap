> **DRAFT — NOT LEGAL ADVICE — LAWYER REVIEW REQUIRED BEFORE SHIPPING**

> **Localize per your jurisdiction.** This is a generic single-country template. Wording, notice periods, age limits, consumer rights and required clauses vary by country and must be adapted by counsel.

**Governing law:** [GOVERNING LAW: TO BE CHOSEN]

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-20 | First draft (workstream W7) |

Placeholders: [COMPANY NAME], [CONTACT EMAIL], [COMPANY ADDRESS], [EFFECTIVE DATE]. Anything marked "to be confirmed by counsel" is not a legal conclusion.

# Data Processing Addendum, EU/UK (draft)

Whether DiviTap needs a DPA depends on who is controller and processor. For the consumer app, [COMPANY NAME] is likely the controller and Supabase and other vendors are its processors. A customer-facing DPA is only needed if [COMPANY NAME] ever processes data for a business customer. To be confirmed by counsel.

## 1. Parties and roles
Controller: [CUSTOMER OR COMPANY NAME]. Processor: [COMPANY NAME] / sub-processor list below.

## 2. Subject matter
Processing of account, group and shared-expense data to provide DiviTap. Duration: while the account exists plus [RETENTION PERIOD].

## 3. Data and people
- People: app users and invited non-users.
- Data: email, display name, shared expense records (integer minor units, currency, merchant, date, card last 4), invitation emails.
- Not processed: raw notification text, bank credentials, special category data (not intentionally collected).

## 4. Processor duties (outline)
Process only on documented instructions; confidentiality; security measures (TLS, row-level security, encrypted local DB); help with data subject requests; breach notice within [HOURS] hours; delete or return data at end; allow audits. Final wording by counsel.

## 5. Sub-processors
| Name | Purpose | Location |
|---|---|---|
| Supabase | Database, auth, functions | [REGION] |
| [EMAIL PROVIDER, if invitations are emailed] | Invitation delivery | [REGION] |
| Sentry (planned) | Crash reports, scrubbed | [REGION] |

## 6. International transfers
Standard contractual clauses or UK addendum where needed. To be confirmed by counsel.

## 7. Signature
[SIGNATORY NAME / DATE]
