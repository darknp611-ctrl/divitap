# Reports

This folder contains **dated snapshots**. They describe a moment in time and are not updated after the fact.

## Current state

For the current state, read [`../engineering/handoff.md`](../engineering/handoff.md). If a report disagrees with the handoff, the handoff wins.

## Index

| Report | What it answers |
|---|---|
| [`audit-report.md`](audit-report.md) | A resume audit of the project's core documents and readiness |
| [`audit-file-by-file.md`](audit-file-by-file.md) | 2026-12-14 cleanup audit: every file group, runtime need and verdict |
| [`content-review.md`](content-review.md) | 2026-12-14: what is inside the files, leftovers and misplaced content |
| [`file-inventory.md`](file-inventory.md) | 2026-12-14: one row per tracked file, what it does, what breaks without it, findings |
| [`maturity-assessment.md`](maturity-assessment.md) | 2026-12-14: honest engineering-maturity scores with evidence |
| [`move-plan.csv`](move-plan.csv) and [`move-plan-rollback.md`](move-plan-rollback.md) | 2026-12-14 archive move and how to undo it |
| [`import-graph.json`](import-graph.json) | 2026-12-14 import map (regex scan, not Graphify) |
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
