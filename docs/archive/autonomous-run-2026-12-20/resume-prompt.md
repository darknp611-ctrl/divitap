Adaptive mode: read only current level + 1-line parent summary from docs/operations/LEVELS.json; log deltas to PLAYBOOK-DELTA.md, update STATE.json level_state on promotion, and never weaken §7/§8 invariants.

# Resume the autonomous run

1. Read `docs/operations/STATE.json`, `docs/operations/USER-TODO.md`, `docs/operations/RUN-REPORT.md` and the open PRs (`gh pr list`).
2. Continue from the first workstream whose status is not `done`. Skip nothing that is already done; check before redoing.
3. Items I completed from USER-TODO.md are ready: unblock the workstream they were blocking.
4. Obey the master prompt boundaries: never merge, never push to `main`, never apply migrations to the live Supabase project, never spend money.
