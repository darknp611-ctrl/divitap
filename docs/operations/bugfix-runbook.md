# Bug-fix runbook

## Severity
| Level | Meaning | Action |
|---|---|---|
| SEV-1 | Data loss, wrong money, privacy or security leak, crash on launch | Fix now, hotfix branch, OTA or new build |
| SEV-2 | A core flow is broken (add expense, split, capture confirm, sync) | Fix in the same session |
| SEV-3 | UI polish, copy, small layout problems | Queue unless it blocks a flow |

## Rules
1. **No fix without a reproduction.** First write a failing test (unit, SQL/RLS or Maestro) that shows the bug. If it cannot be reproduced, say so and ask for more detail; do not guess a fix.
2. **No money, split, currency or ledger change without a new test.** Money stays integer minor units, the ledger stays append-only.
3. Smallest fix at the root cause; grep every caller of what you change.
4. A fix branch is `fix/<short-name>` and must pass lint, typecheck, unit tests and the affected Maestro flow before a PR opens.
5. Never put amounts, merchant names, user ids or notification text in a report, a log or a test fixture.

## Triage (top of every fix chat)
- [ ] Error ID (`ERR-YYYY-MM-DD-XXXX`), app version and build, device and Android version
- [ ] Screen and exact steps; expected vs actual
- [ ] Screenshot checked for private data
- [ ] Severity chosen from the table
- [ ] Can I reproduce it? (yes: write the failing test; no: stop and ask)

## Verify
Run `npm run lint`, `npm run typecheck`, `npm run test`, the affected Maestro flow (device animations off, see `docs/engineering/testing.md`), then open the PR with the failing test named in the description.
