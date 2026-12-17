# Contributing to DiviTap

Thanks for helping build DiviTap. This document is the human version of the rules. AI coding sessions should also read [`AGENTS.md`](AGENTS.md).

## Read first

1. [`README.md`](README.md) — what the product is and where everything lives.
2. [`docs/product/spec.md`](docs/product/spec.md) — the product contract.
3. [`docs/architecture/README.md`](docs/architecture/README.md) — how the system fits together.
4. [`docs/engineering/handoff.md`](docs/engineering/handoff.md) — what is happening right now.

## Non-negotiables

These are product and safety rules, not style preferences.

- **Money is integer minor units plus an ISO currency code.** Never use floating point for money.
- **The ledger is append-only.** Edits and deletes are new records. Never overwrite history.
- **Unconfirmed captures stay on the device.** Raw notification text is discarded after parsing and is never stored or uploaded.
- **A capture never creates a shared debt without user confirmation.**
- **No secrets in git.** The service-role key never goes into the app. Only the anon key ships.
- **Original name, design, and assets.** Do not copy any other app's code, text, or visuals.
- **Never delete or weaken a failing test.** Never claim something works without running it.

## Branching

Branch from `main`. Use a short, descriptive name:

| Prefix | Use |
|---|---|
| `feat/` | New user-facing behavior |
| `fix/` | Bug fix |
| `chore/` | Build, tooling, dependencies |
| `docs/` | Documentation only |
| `phase/` | Multi-week product phases (maintainers) |

Keep branches small. One logical change per pull request is easier to review and to revert.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```text
feat(capture): suggest a payment from a wallet notification
fix(sync): keep the outbox row when upload is rejected
docs(operations): explain the release workflow
```

Write the subject in the imperative mood. Explain the why in the body when it is not obvious.

## Definition of done

A change is done when:

- [ ] `npm run lint` passes.
- [ ] `npm run typecheck` passes.
- [ ] `npm test` passes.
- [ ] `npm run test:db` passes when SQL, migrations, or RLS changed.
- [ ] Relevant Maestro flows pass when UI or navigation changed.
- [ ] New interactive UI has a stable `testID` or `accessibilityLabel`.
- [ ] Documentation is updated in the same pull request.
- [ ] No secrets, tokens, or personal data are added.
- [ ] `npm run docs:check` passes when documentation links changed.

For an honest gate report, list what you ran and what you could not verify. Do not hide a skipped test.

## Pull requests

Use the repository pull request template. A good PR answers:

1. What problem does this solve?
2. What changed, and why this approach?
3. What did you run to verify it?
4. What could not be verified, and why?
5. Does it change money, ledger, sync, privacy, or release behavior?

Small screenshots or screen recordings help for UI changes. Link the issue or phase document.

## Code layout

| Area | Rule |
|---|---|
| `packages/core` | Pure TypeScript. No React, React Native, Expo, or UI imports. |
| `packages/ui` | Components and tokens only. No screen-specific business logic. |
| `apps/mobile` | UI, navigation, local database, platform bridges. |
| `supabase` | Migrations are append-only; add a test for new policies. |
| `scripts` | Cross-platform where practical; document PowerShell-only scripts. |
| `docs` | Lowercase kebab-case filenames, one topic per file. |

## Design and styling

All styling comes from design tokens:

```text
design/tokens.json -> npm run design:build -> packages/ui/src/theme/tokens.ts
```

Do not hardcode colors, font sizes, or spacing in screens. ESLint enforces the main cases. Use the shared components in `packages/ui` first.

## Documentation

- Start at [`docs/README.md`](docs/README.md).
- Put a document in the folder that matches its audience, not its file type.
- Active docs describe the current system. Historical reports belong in `docs/reports/`.
- Do not rewrite a historical report. Add a new one.
- Keep filenames lowercase and kebab-case.
- Run `npm run docs:check` after changing links.

## Release

Only maintainers run the release workflow. The process, secrets, and rollback steps are in [`docs/operations/release.md`](docs/operations/release.md). The CI/CD reference is [`docs/operations/ci-cd.md`](docs/operations/ci-cd.md).

## Questions

Open a discussion or ask the repository owner. For security issues, follow [`SECURITY.md`](SECURITY.md) instead of opening a public issue.
