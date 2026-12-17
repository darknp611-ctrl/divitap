# @divitap/core

Pure TypeScript domain logic. No React, React Native, Expo, or UI imports. This package runs in milliseconds under Vitest and is safe to reuse on any JavaScript runtime.

## Rules

- Money is an integer in minor units plus an ISO currency code. No floats.
- The ledger is append-only. Corrections are new records.
- A capture never creates a shared debt without confirmation.
- Raw notification text is discarded after parsing.
- Keep the package platform-free. ESLint enforces the import restriction.

## Modules

| File | Responsibility |
|---|---|
| `money.ts` | Minor-unit money, currency, rounding, formatting |
| `splits.ts` | Equal, exact, percentage, share, and itemized splits |
| `ledger.ts` | Append-only ledger entries and balances |
| `pairwise.ts` | Pairwise balances and simplified debts |
| `sync.ts` | Outbox and sync orchestration types |
| `uploadOrder.ts` | Parent-first upload ordering |
| `pull.ts` | Pull-sync planning |
| `syncBackoff.ts` | Retry and backoff policy |
| `identity.ts` | Local identity to real user migration |
| `capture.ts` | Notification parsing and capture candidates |
| `iosCapture.ts` | iOS capture source parsing |
| `signedConfig.ts` | Signed parser configuration verification |
| `recurring.ts` | Recurring expense rules |
| `importSplitwise.ts` | CSV import from other expense apps |
| `personal.ts` | Personal spaces, categories, monthly close |
| `merchantRules.ts` | Merchant rules and suggestions |
| `insights.ts` | Insights and summaries |
| `reports.ts` | Read-only reports |
| `authLinks.ts` | Auth deep-link handling |
| `index.ts` | Public exports |

## Usage

```ts
import { addMoney, splitEqual, type Money } from '@divitap/core';

const total: Money = { amountMinor: 1450, currency: 'USD' };
const shares = splitEqual(total.amountMinor, ['alice', 'bob']);
const combined = addMoney(total, { amountMinor: 300, currency: 'USD' });
```

Use the exported helpers rather than re-implementing money or split math in the app.

## Tests

```bash
npm test
```

Property-based tests use `fast-check`. When you change money, split, or balance logic, add a property test and at least one concrete example.

The notification parser is tested against [`../../tests/fixtures/notifications/corpus.json`](../../tests/fixtures/notifications/corpus.json).

## Adding a module

1. Keep it pure TypeScript.
2. Export it from `src/index.ts`.
3. Add tests in `src/__tests__/`.
4. Document the responsibility in this README.
5. Run `npm run lint`, `npm run typecheck`, and `npm test`.

## Related documents

- [`../../docs/architecture/README.md`](../../docs/architecture/README.md)
- [`../../docs/product/glossary.md`](../../docs/product/glossary.md)
- [`../../AGENTS.md`](../../AGENTS.md)
