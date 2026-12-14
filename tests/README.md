# Tests and Fixtures

Shared test data for the repository.

## Notification fixture corpus

[`fixtures/notifications/corpus.json`](fixtures/notifications/corpus.json) is the parser test corpus. It contains sanitized and synthetic payment notifications per wallet and language, plus negative samples such as promotions, OTPs, declined payments, refunds, and duplicates.

Each fixture has:

| Field | Meaning |
|---|---|
| `id` | Stable identifier used in test output |
| `synthetic` | `true` for authored fixtures; sanitized real samples are marked separately |
| `packageName` | Wallet app package |
| `language` | Notification language |
| `title`, `text` | Notification content |
| `timestampMs` | Event time |
| `expected.shouldCapture` | Whether the parser should create a capture |
| `expected.amountMinor` | Expected integer minor units, when captured |
| `expected.currency` | Expected ISO currency code |
| `expected.merchant` | Expected merchant text |
| `expected.cardLast4` | Expected card suffix, when present |
| `expected.status` | `POSTED`, `PENDING`, `DECLINED`, `REFUND`, and so on |

## Adding a fixture

1. Remove or replace every personal detail: names, card numbers, merchants, amounts, timestamps.
2. Mark authored examples with `"synthetic": true`.
3. Add the smallest fixture that proves the behavior.
4. Add a negative fixture when the parser must ignore a message.
5. Run `npm test`.
6. Update the README if the schema changes.

## Privacy rules

- Never commit a real notification with personal data.
- Never add a screenshot or log containing a real payment.
- Keep the corpus focused on parser behavior, not on a real person's spending.

## Related documents

- [`../packages/core/README.md`](../packages/core/README.md)
- [`../docs/engineering/testing.md`](../docs/engineering/testing.md)
