# DiviTap Documentation

> Start here. The folders are organized by audience, not by file type.

## I want to…

| Goal | Read |
|---|---|
| Understand the product | [`product/spec.md`](product/spec.md), [`product/roadmap.md`](product/roadmap.md) |
| Learn the domain language | [`product/glossary.md`](product/glossary.md) |
| Set up my machine | [`onboarding/local-setup.md`](onboarding/local-setup.md) |
| Know what is happening now | [`engineering/handoff.md`](engineering/handoff.md) |
| Understand the system | [`architecture/README.md`](architecture/README.md) |
| Work on the mobile app | [`../apps/mobile/README.md`](../apps/mobile/README.md) |
| Work on money or splits | [`../packages/core/README.md`](../packages/core/README.md) |
| Work on UI or tokens | [`design/README.md`](design/README.md), [`../packages/ui/README.md`](../packages/ui/README.md) |
| Work on the database | [`../supabase/README.md`](../supabase/README.md) |
| Run tests | [`engineering/testing.md`](engineering/testing.md) |
| Run manual device checks | [`engineering/manual-test-checklist.md`](engineering/manual-test-checklist.md) |
| Release the app | [`operations/release.md`](operations/release.md) |
| Understand CI/CD | [`operations/ci-cd.md`](operations/ci-cd.md) |
| Read legal policies | [`legal/`](legal/) |
| Find a historical report | [`reports/`](reports/) |
| Find archived material | [`archive/`](archive/) |

## Folder map

| Folder | Audience | Contents |
|---|---|---|
| `onboarding/` | New engineers | Day-one checklist and local setup |
| `product/` | Everyone | Spec, roadmap, decisions, glossary |
| `architecture/` | Engineers | System overview and sync designs |
| `design/` | Design and mobile engineers | Design system and wireframes |
| `engineering/` | Engineers | Handoff, progress log, blockers, testing |
| `operations/` | Maintainers | CI/CD, release, store, iOS |
| `legal/` | Everyone | Privacy, terms, account deletion, third-party licenses |
| `reports/` | Everyone | Dated snapshots: audits, gates, setup, POC |
| `archive/` | Everyone | Original prompts and reference material |

## Documentation rules

1. **Living docs describe the current system.** Snapshots describe a moment in time.
2. **Never rewrite a historical report.** Add a new report with a new date.
3. **One topic per file.** If a document grows two audiences, split it.
4. **Lowercase kebab-case filenames.** `manual-test-checklist.md`, not `MANUAL_TEST_CHECKLIST.md`.
5. **Link, do not duplicate.** Cross-link instead of copying paragraphs.
6. **Every folder has a README.** It explains what belongs there.
7. **Run `npm run docs:check`** after changing links.

## Current state vs history

- **Current state:** [`engineering/handoff.md`](engineering/handoff.md)
- **Chronological history:** [`engineering/progress-log.md`](engineering/progress-log.md)
- **Open blockers:** [`engineering/blockers.md`](engineering/blockers.md)
- **Dated snapshots:** [`reports/`](reports/)

If a report disagrees with the handoff, the handoff wins. The report is still useful for understanding why a decision was made.

## For AI coding sessions

[`../AGENTS.md`](../AGENTS.md) holds the rules for every AI tool; `.agents/workflows/` holds its three commands, and `.claude/` only a bug-fix prompt. Read `AGENTS.md` first, then `engineering/handoff.md`, then only the files needed for the task.
