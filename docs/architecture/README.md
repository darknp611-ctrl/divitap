# Architecture

DiviTap is a local-first mobile app with a small cloud backend. The phone owns the working copy; Supabase is the shared source of truth for groups.

## System overview

```mermaid
flowchart LR
  subgraph Phone["Android / iOS device"]
    UI["React Native app\napps/mobile"]
    UIKIT["Design system\npackages/ui"]
    CORE["Pure domain logic\npackages/core"]
    CAP["Android capture module\nKotlin NotificationListenerService"]
    DB[("SQLCipher SQLite\nlocal-first")]
    INBOX["Pending Inbox\nunconfirmed captures"]

    UI --> UIKIT
    UI --> CORE
    CAP --> INBOX
    INBOX --> UI
    CORE <--> DB
    UI <--> DB
  end

  subgraph Cloud["Supabase"]
    AUTH["Auth"]
    PG[("Postgres + RLS")]
  end

  DB -->|"outbox upload\nparent-first"| PG
  PG -->|"pull sync"| DB
  UI <--> AUTH
```

## Modules

| Module | Responsibility | Must not |
|---|---|---|
| `apps/mobile` | Screens, navigation, local database, platform bridges, capture consent | Contain money or split rules that belong in `packages/core` |
| `packages/core` | Money, splits, ledger, sync ordering, capture parsing, reports, recurring, imports | Import React, React Native, Expo, or UI code |
| `packages/ui` | Design tokens, theme, shared components | Contain screen-specific business logic |
| `apps/mobile/modules/divitap-capture` | Android notification listener, parser bridge, quick actions, instrumentation | Store raw notification text |
| `supabase` | Postgres schema, RLS policies, migrations, database tests | Trust the client for authorization |
| `design` | Token source, brand assets, store artwork | Be edited only in generated output |

## Data flow

### Capture to ledger

1. The user grants notification access to chosen wallet apps.
2. The Android capture module receives a notification and parses it on the device.
3. The parser returns a draft: amount in minor units, currency, merchant, card last four, status.
4. The draft appears in the Pending Inbox. Raw notification text is discarded.
5. The user confirms, edits, or dismisses it.
6. Only a confirmed capture becomes a ledger entry.
7. The ledger entry enters the outbox for upload.

### Sync

1. Personal data stays on the device unless the person turns on personal sync (off by default). Then profiles and entries go to owner-only tables that no group or debt calculation reads.
2. Group, member, and friend rows upload before ledger rows that reference them (parent-first upload).
3. Other members' entries arrive through pull sync.
4. The ledger stays append-only; conflicts become new records, not overwrites.
5. Row Level Security on the server enforces who can read or write each row.

## Invariants

These are enforced in code, tests, and review:

- Money is an integer in minor units plus an ISO currency code. No floats.
- The ledger is append-only.
- Unconfirmed captures stay on the device.
- Raw notification text is never stored or uploaded.
- A capture never creates a shared debt without confirmation.
- The service-role key never ships in the app.
- Every shared table has an RLS policy and a database test.

## Sync design documents

| Design | Document |
|---|---|
| Identity migration | [`sync/01-identity-migration.md`](sync/01-identity-migration.md) |
| Parent-first upload | [`sync/02-parent-first-upload.md`](sync/02-parent-first-upload.md) |
| Pull sync | [`sync/03-pull-sync.md`](sync/03-pull-sync.md) |
| Auth edge cases | [`sync/04-auth-edge-cases.md`](sync/04-auth-edge-cases.md) |
| Automatic sync | [`sync/05-automatic-sync.md`](sync/05-automatic-sync.md) |

## Related documents

- Product spec: [`../product/spec.md`](../product/spec.md)
- Security policy: [`../../SECURITY.md`](../../SECURITY.md)
- Database: [`../../supabase/README.md`](../../supabase/README.md)
- Core rules: [`../../packages/core/README.md`](../../packages/core/README.md)
