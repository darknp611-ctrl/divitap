# Reports

This folder contains **dated snapshots**. They describe a moment in time and are not updated after the fact.

## Current state

For the current state, read [`../engineering/handoff.md`](../engineering/handoff.md). If a report disagrees with the handoff, the handoff wins.

## Index

| Report | What it answers |
|---|---|
| [`audit-file-by-file.md`](audit-file-by-file.md) | 2026-12-14 cleanup audit: every file group, runtime need and verdict |
| [`content-review.md`](content-review.md) | 2026-12-14: what is inside the files, leftovers and misplaced content |
| [`maturity-assessment.md`](maturity-assessment.md) | 2026-12-14: honest engineering-maturity scores with evidence |
| [`code-audit-2026-12-22.md`](code-audit-2026-12-22.md) | 2026-12-22: line-by-line code audit |
| [`gate-report.md`](gate-report.md) | Phase gate results: what passed, what could not be verified |
| [`poc-results.md`](poc-results.md) | Phase 0 proof-of-concept results |

The setup, inventory and move reports of December 2026 are in [`../archive/setup-2026-12/`](../archive/setup-2026-12/).

## Rules

1. Do not edit a report to make it match today. Add a new report.
2. Put the date, phase, and author context near the top.
3. Say what could not be verified. Honest gaps are more useful than a clean-looking report.
4. Paths mentioned inside a report reflect the repository at the time it was written.

## Adding a report

Use a descriptive lowercase kebab-case filename. Add a date or phase when it helps sorting. Link it from this index in the same pull request.
