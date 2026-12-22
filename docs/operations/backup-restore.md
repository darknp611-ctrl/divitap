# Backup and restore

## Targets (free tier)
- **RPO (data you can lose): 24 hours.** One run of `scripts/db-backup.ps1` per day once there are real users; weekly before that. The free Supabase plan has no point-in-time recovery; whether it keeps any automatic backups: check current Supabase pricing/docs.
- **RTO (time to be back): 4 hours** for one person: new free project, restore, repoint the app via OTA update.

## Take a backup
```powershell
$env:DIVITAP_DB_URL = 'postgresql://postgres@db.<ref>.supabase.co:5432/postgres'
$env:PGPASSWORD = '<password>'     # never commit this
./scripts/db-backup.ps1            # writes backups/divitap-<timestamp>.dump, keeps the newest 14
```
Needs `pg_dump` 17+ (PostgreSQL client tools). Use the direct or session-pooler connection string, not the transaction pooler. Keep a second copy on another device or in an encrypted folder. The file holds user emails and password hashes (live sessions are left out): never put it in git (`backups/` is ignored). The script was only syntax-checked in W5, not run against a real database.

## Restore drill (once before launch, then every quarter)
Use a **scratch** target, never the live project.
1. Create a new free Supabase project (or `npx supabase start` locally) and set `$env:DRILL_DB_URL` to its connection string.
2. Restore:
   ```powershell
   pg_restore --dbname=$env:DRILL_DB_URL --no-owner --clean --if-exists backups/divitap-<timestamp>.dump
   ```
   Errors about `auth` objects that already exist are expected on a fresh Supabase project; the `divitap` tables must restore cleanly. If `auth.users` collides, restore only `--schema=divitap` and let people sign in again.
3. Permissions: the dump has none (`--no-privileges`), so table and function grants, and the limits on them, are missing. Do not re-run a single old migration: it brings back old function bodies. Instead start the target from the migrations (`npx supabase db push`), then restore the data only: `pg_restore --data-only --disable-triggers --schema=divitap`. Then add `divitap` to **Settings > API > Exposed schemas**.
4. Verify: row counts of `divitap.ledger_entries` match production; run `supabase/tests/rls_structural_audit_test.sql`; sign in from the app with a test account.
5. Write down the elapsed time. If it is over the RTO, fix the slowest step.

## Real recovery
1. Take the drill steps against a new project.
2. Point the app at it: change `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the EAS `production` environment and publish an update (`ota-updates.md`).
3. Rotate secrets that touched the old project (`secrets-rotation.md`).
4. Record the incident and the data gap in `docs/operations/DECISIONS.md`.

Phones keep a local SQLite copy and re-sync, so after a restore they push recent rows back. The append-only ledger and idempotency keys should make that safe; check it during the drill.
