# Found bugs

### BUG-001 — Share tokens stored in plaintext
- **Found by:** W5 database audit (see `docs/operations/db-audit.md` on PR #20).
- **Repro:** compare the share-link token column with the invite token column; invite tokens are hashed, share tokens are not.
- **Severity:** SEV-2 (anyone with read access to the table could use a share link).
- **Proposed fix:** hash share tokens like invite tokens, with a migration and a test. Needs your decision; not fixed in this run.
