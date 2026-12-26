> **DRAFT — NOT LEGAL ADVICE — LAWYER REVIEW REQUIRED BEFORE SHIPPING**

> **Localize per your jurisdiction.** This is a generic single-country template. Wording, notice periods, age limits, consumer rights and required clauses vary by country and must be adapted by counsel.

**Governing law:** [GOVERNING LAW: TO BE CHOSEN]

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-20 | First draft (workstream W7) |

Placeholders: [COMPANY NAME], [CONTACT EMAIL], [COMPANY ADDRESS], [EFFECTIVE DATE]. Anything marked "to be confirmed by counsel" is not a legal conclusion.

# Apple App Privacy ("nutrition label") answers (draft)

Status: iOS build is not shipped yet, so confirm against the real iOS build. Capture of payment notifications is Android only for now; iOS capture design is separate (Shortcuts-based). Answers below assume signed-in sync.

## Data linked to the user
| Apple category | Collected | Used for | Tracking |
|---|---|---|---|
| Contact info: email address | Yes | App functionality | No |
| Contact info: name | Yes | App functionality | No |
| Identifiers: user ID | Yes | App functionality | No |
| Financial info: other financial info (confirmed shared expenses) | Yes | App functionality | No |

## Data not collected
Location, contacts, browsing history, search history, health, photos (receipt scanning is on device), purchases, advertising data, precise diagnostics (crash reporting is planned; update when Sentry ships).

## Other answers
- Tracking across other companies' apps or sites: No.
- Third-party advertising: No ad SDK.
- Account deletion in app: yes (required by Apple).
- Privacy policy URL: [PRIVACY POLICY URL].

Counsel and the developer to verify each row against the final SDK list before submission.
