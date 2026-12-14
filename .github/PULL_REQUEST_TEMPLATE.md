## Summary

<!-- What problem does this solve, and what changed? -->

## Type of change

- [ ] Feature
- [ ] Bug fix
- [ ] Refactor or tooling
- [ ] Documentation
- [ ] Release or build
- [ ] Security or data handling

## Verification

<!-- List the exact commands and flows you ran. Do not claim what you did not run. -->

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run test:db` (if SQL, migrations, or RLS changed)
- [ ] Relevant Maestro flow(s) (if UI or navigation changed)
- [ ] `npm run docs:check` (if documentation links changed)

## Risk review

- [ ] Money still uses integer minor units plus an ISO currency code.
- [ ] The ledger remains append-only.
- [ ] Raw notification text is not stored or uploaded.
- [ ] A capture cannot create a shared debt without confirmation.
- [ ] No secrets, tokens, or personal data are included.
- [ ] New shared tables have RLS policies and tests.

## Screenshots or notes

<!-- UI changes: before/after. Anything reviewers should know. -->

## Related issues

<!-- Closes #... -->
