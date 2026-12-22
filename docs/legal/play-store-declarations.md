> **DRAFT — NOT LEGAL ADVICE — LAWYER REVIEW REQUIRED BEFORE SHIPPING**

> **Localize per your jurisdiction.** This is a generic single-country template. Wording, notice periods, age limits, consumer rights and required clauses vary by country and must be adapted by counsel.

**Governing law:** [GOVERNING LAW: TO BE CHOSEN]

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-20 | First draft (workstream W7) |

Placeholders: [COMPANY NAME], [CONTACT EMAIL], [COMPANY ADDRESS], [EFFECTIVE DATE]. Anything marked "to be confirmed by counsel" is not a legal conclusion.

# Google Play declarations summary (draft)

Full, authoritative text lives in [../operations/play-store-declarations.md](../operations/play-store-declarations.md). This page is a short legal-review copy. If they differ, fix both.

## Data safety answers (short)
| Data | Collected | Shared | Purpose |
|---|---|---|---|
| Email address | Yes (signed-in users) | No | Account |
| Name | Yes | With members of the user's groups | App function |
| User IDs | Yes | With group members | App function |
| Financial info: other (confirmed shared expenses) | Yes | With the group or friend only | App function |
| Diagnostics via ML Kit | Per Google's disclosure | No | Analytics by Google |
| Crash logs | No (Sentry planned; update when shipped) | | |
| Location, contacts, messages, ads | No | | |

Encrypted in transit: yes. Deletion: in-app and via [delete-account.md](delete-account.md). Verify against the final release build and Google's current ML Kit page.

## NotificationListenerService justification
DiviTap uses `BIND_NOTIFICATION_LISTENER_SERVICE` for one core feature: opt-in expense detection from wallet and banking apps the user picks. A prominent in-app disclosure appears before Android's settings screen opens. Notifications from other apps are dropped in memory. Raw text is discarded after parsing, never stored or uploaded. Unconfirmed captures stay on the device. A capture never creates a shared debt without confirmation. No bank credentials are collected. Counsel to confirm the wording matches Play policy at submission time.

## Financial features
None declared. DiviTap records expenses and settlements only and does not move money.
