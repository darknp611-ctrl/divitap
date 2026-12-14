# Reports

This folder contains **dated snapshots**. They describe a moment in time and are not updated after the fact.

## Current state

For the current state, read [`../engineering/handoff.md`](../engineering/handoff.md). If a report disagrees with the handoff, the handoff wins.

## Index

| Report | What it answers |
|---|---|
| [`audit-report.md`](audit-report.md) | A resume audit of the project's core documents and readiness |
| [`e2e-setup-report.md`](e2e-setup-report.md) | How the Android E2E environment was set up and verified |
| [`gate-report.md`](gate-report.md) | Phase gate results: what passed, what could not be verified |
| [`poc-results.md`](poc-results.md) | Phase 0 proof-of-concept results |
| [`setup-log.md`](setup-log.md) | Chronological development environment setup log |
| [`setup-report.md`](setup-report.md) | Development environment setup report |

## Rules

1. Do not edit a report to make it match today. Add a new report.
2. Put the date, phase, and author context near the top.
3. Say what could not be verified. Honest gaps are more useful than a clean-looking report.
4. Paths mentioned inside a report reflect the repository at the time it was written.

## Adding a report

Use a descriptive lowercase kebab-case filename. Add a date or phase when it helps sorting. Link it from this index in the same pull request.
