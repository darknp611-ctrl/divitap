# Move plan: how it will be executed, verified and rolled back

Applies to `move-plan.csv`. Nothing here has been run. It waits for your approval.

## Execution (after approval)

1. Branch is already `chore/repo-cleanup-audit`. Your uncommitted work (`gate.md`, `apps/mobile/package.json`, `package-lock.json`) stays uncommitted and is not mixed into the cleanup commits.
2. Record SHA-256 of the 20 source files.
3. The 20 sources are **untracked**, so `git mv` cannot move them. Use a plain move (`Move-Item`), then `git add` the destination. Tracked files, if any are added later, get `git mv`.
4. Destination drops the `.dev/` segment on purpose: `.gitignore` ignores `.dev/`, so files under it would never be committed.
5. Re-hash the destinations and compare to step 2: all 20 must match.
6. Edit `.gitignore` (add `_attic/`) and add one row to `docs/archive/README.md`.
7. Re-run `npm run lint`, `typecheck`, `test`, `docs:check`, and the Metro export. Compare to the baseline in `audit-file-by-file.md` (all pass, 97 tests, 61 doc files, 183 links, 3,065 modules). `docs:check` will count more files and may flag relative links inside the moved notes; if so, fix only the new links.
8. Small commits: (a) move, (b) `.gitignore` + archive README row.

## Rollback

| Situation | Command / action |
|---|---|
| Undo before committing | Move the 20 files back to `_attic/previous-redesign-research/.dev/...` and `git restore .gitignore docs/archive/README.md` |
| Undo after committing | `git revert <commit>` for each cleanup commit (revert the move; the files return to `docs/archive/...`, then move them back by hand if you want them in `_attic`) |
| Anything unexpected | Restore from `E:\Backups\DiviTap-2026-12-14`; the hash list is `E:\Backups\DiviTap-2026-12-14-manifest.sha256` (2,131 files; verify with `sha256sum -c`) |
| Abandon the whole pass | `git switch chore/repo-polish-2026-12-13`. The branch carries your uncommitted changes with it; nothing is lost |

## Not covered

- The REVIEW rows (license, `eas.json`, web dependencies, `_attic` images and generated output) are decisions, not moves.
- Deleting anything. Nothing in this plan deletes.
