# Found bugs

### BUG-001 — Share tokens stored in plaintext (FIXED by migration 17)
- **Found by:** W5 database audit (see `docs/operations/db-audit.md` on PR #20).
- **Repro:** compare the share-link token column with the invite token column; invite tokens are hashed, share tokens are not.
- **Severity:** SEV-2 (anyone with read access to the table could use a share link).
- **Proposed fix:** hash share tokens like invite tokens, with a migration and a test. Done in migration 17: only a hash of the token is stored.

## BUG-002 — Some labels lose their last word after switching theme live

- **Repro:** Settings, Appearance, tap Light. On Personal, 'Tap chart for detailed report' shows as 'Tap chart for detailed'; on Settings the 'Capture off' chip shows 'Capture'. After closing and reopening the app both are complete.
- **Severity:** SEV-4, cosmetic, only until the next launch.
- **Suspected cause:** stale native text measurement after the theme colours change at runtime. Not confirmed.
- **Proposed fix:** not found yet. Remounting the root would lose screen state, so it was not done.
