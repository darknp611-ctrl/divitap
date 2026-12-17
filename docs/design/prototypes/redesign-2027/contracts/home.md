# Home

Example contract. Replace with the real one when the Home redesign is approved.

## Reads
- groups: id, name, balance_minor, currency
- ledger_entries: recent 20, with merchant and amount

## Actions
- settle_up(group_id, amount_minor)

## States
- loading, empty, error, offline

## Permissions
- Only rows the signed-in user can see (RLS)

## Offline
- Show cached rows; queue settle-up in the outbox
