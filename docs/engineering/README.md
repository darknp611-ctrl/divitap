# Engineering

This folder is the working memory of the engineering team.

## Start with the handoff

[`handoff.md`](handoff.md) is the single source of truth for the current state: what is done, what is in progress, what is broken, and what comes next. Read it before starting a task.

## Living documents

| Document | Purpose | Update rule |
|---|---|---|
| [`handoff.md`](handoff.md) | Current state and next tasks | Update after every task |
| [`progress-log.md`](progress-log.md) | Append-only chronological history | Append a dated entry; never rewrite old entries |
| [`blockers.md`](blockers.md) | Known blockers and mitigations | Add when blocked; remove when resolved |

## Testing

| Document | Purpose |
|---|---|
| [`testing.md`](testing.md) | Test strategy and layers |
| [`manual-test-checklist.md`](manual-test-checklist.md) | Real-device checks that cannot be automated |
| [`../../.maestro/README.md`](../../.maestro/README.md) | Android end-to-end flows |
| [`../../tests/README.md`](../../tests/README.md) | Notification parser fixtures |

## Architecture and design

- [`../architecture/README.md`](../architecture/README.md)
- [`../design/README.md`](../design/README.md)
- [`../../packages/core/README.md`](../../packages/core/README.md)
- [`../../apps/mobile/README.md`](../../apps/mobile/README.md)

## Writing rules

- Put current state in `handoff.md`, not in a new file.
- Put history in `progress-log.md`; do not edit yesterday's entry.
- Put a point-in-time report in [`../reports/`](../reports/).
- Put a reusable runbook in [`../operations/`](../operations/).
- Link to code paths instead of pasting large snippets.
