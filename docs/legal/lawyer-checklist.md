> **DRAFT — NOT LEGAL ADVICE — LAWYER REVIEW REQUIRED BEFORE SHIPPING**

> **Localize per your jurisdiction.** This is a generic single-country template. Wording, notice periods, age limits, consumer rights and required clauses vary by country and must be adapted by counsel.

**Governing law:** [GOVERNING LAW: TO BE CHOSEN]

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-20 | First draft (workstream W7) |

Placeholders: [COMPANY NAME], [CONTACT EMAIL], [COMPANY ADDRESS], [EFFECTIVE DATE]. Anything marked "to be confirmed by counsel" is not a legal conclusion.

# Lawyer Review Checklist

Items for counsel before shipping. Tick when answered.

1. [ ] Choose the governing law, venue and consumer carve-outs for the terms.
2. [ ] Decide the legal entity that offers the app (see [company-entity-note.md](company-entity-note.md)).
3. [ ] Confirm the minimum age and any parental consent rules in target countries.
4. [ ] Review the notification-capture consent flow and wording under privacy and wiretap or interception laws in target countries.
5. [ ] Confirm that discarding raw notification text and keeping only parsed fields is accurately described.
6. [ ] Map legal bases for each processing activity (GDPR/UK GDPR) and decide whether a DPO or EU/UK representative is needed.
7. [ ] Review retention and the append-only ledger against the right to erasure; confirm that "Deleted user" anonymisation is enough.
8. [ ] Confirm whether a DPA is needed and finalise the sub-processor list (Supabase, email provider, Sentry when added, rates service).
9. [ ] Check international transfer safeguards for the chosen hosting region.
10. [ ] Review the claim that the app is not a payment or money service business and does not need a financial licence.
11. [ ] Review the liability limits, warranty disclaimers and "settlement is a record only" language.
12. [ ] Check Google Play Data safety answers and Apple privacy labels against the final build.
13. [ ] Review invitation emails and anti-spam rules for emailing non-users.
14. [ ] Trademark clearance and filing plan (see [trademark-checklist.md](trademark-checklist.md)).
15. [ ] Review third-party licences, including ML Kit terms, and the open-source notice file.
