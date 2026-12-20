# Rollback

| Layer | How |
|---|---|
| Code | `git revert <merge-commit>` on a branch, open a PR. Never rewrite `main`. |
| OTA (EAS Update) | Republish the previous update to the same branch (see `ota-updates.md` once W5 lands) or point the channel at an older update. Native changes cannot roll back by OTA; ship a new build. |
| Supabase migration | Every migration needs a documented rollback file. Draft it, test it on a local database, then run it by hand after review. Never `db reset` on the hosted project. |
| App data | The ledger is append-only: fix a wrong record with a new correcting record, never delete history. |
