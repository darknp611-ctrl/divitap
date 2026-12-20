# Plugins used by the autonomous run

Run start 2026-12-20T06:04:49Z. No install was needed: every role in the master prompt was already installed in this Claude Code session, so nothing was fetched or run (no `npx` installs, no network).

| Role | Skill / plugin present | Used for |
|---|---|---|
| Superpowers | `superpowers:*` | planning, TDD, verification |
| Frontend Design | `frontend-design:frontend-design` | screens |
| UI UX Pro Max | `ui-ux-pro-max:*` | tokens, intake |
| ECC | `ecc:*` (security, database-reviewer, code-reviewer) | review gates |
| Impeccable | `impeccable:impeccable` | visual QA |
| Unslop | `unslop:unslop` (one plugin, so no seira-14 vs marcosnovo choice) | anti-slop audit |

Source URLs, versions and commit SHAs are not recorded: the session does not expose them for installed plugins. If they are needed, check `/plugin`.
