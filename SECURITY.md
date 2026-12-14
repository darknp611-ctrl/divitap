# Security Policy

## Reporting a vulnerability

Do **not** open a public issue for a security problem.

Use GitHub's private vulnerability reporting on this repository. If that is not enabled, contact the repository owner directly through GitHub. Include:

- What you found and why it matters.
- Steps to reproduce, or a proof of concept.
- The affected version, commit, or branch.
- Any data that might be exposed.

You will get an acknowledgement as soon as possible. Please give us time to fix the issue before disclosing it publicly.

## Supported versions

Security fixes are applied to the latest `main` branch and the current pre-release line. Older phase branches are not maintained.

## Secrets

- `.env`, `.env.local`, and `.env.*` are ignored by git. Only `.env.example` is committed.
- The service-role key must never appear in the mobile app, a screenshot, a log, or a pull request.
- The app ships only the Supabase anon key, protected by Row Level Security.
- Android upload keystores and passwords live in GitHub Actions secrets, never in the repository.
- If a secret is committed, rotate it first, then remove it from history. Removing the commit is not enough.

## Data handling rules

DiviTap is local-first. These rules are part of the product contract:

- Raw notification text is parsed on the device and discarded. It is never stored or uploaded.
- Unconfirmed captures stay on the device until the user confirms or dismisses them.
- A capture never creates a shared debt without confirmation.
- Shared data is protected by Postgres Row Level Security. Every shared table must have a policy and a test.
- The ledger is append-only. Deletes and edits are new records, not destructive updates.
- Receipt images are processed on the device. The raw image is not uploaded by default.

## Secure development

- Follow the non-negotiables in [`CONTRIBUTING.md`](CONTRIBUTING.md).
- Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run test:db` before merging.
- Treat new native code, deep links, auth callbacks, and SQL policies as security-sensitive.
- Prefer least privilege: request only the Android permissions the feature needs.
- Keep dependencies current, but review native and auth-related upgrades carefully.

## Out of scope

The following are not vulnerabilities by themselves:

- A rooted or jailbroken device.
- A user sharing their own screen or credentials.
- A denial of service that requires physical access to the device.
- Missing security headers on a static documentation page.

Thank you for helping keep DiviTap and its users safe.
