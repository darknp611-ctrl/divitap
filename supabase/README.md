# Supabase

Local Postgres, Auth, and Row Level Security for DiviTap.

## Layout

| Path | Contents |
|---|---|
| `config.jsonc` | Supabase CLI configuration |
| `migrations/` | Append-only SQL migrations |
| `tests/` | SQL tests for schema, policies, and RPC behavior |
| `.temp/` | Local CLI state (ignored) |

## Local development

```bash
npx supabase start
npx supabase status
```

Apply migrations and run the database tests:

```bash
npm run test:db
```

`npm run test:db` uses the local Supabase Postgres container and runs every file in `supabase/migrations/` and `supabase/tests/` in name order.

Reset the local database:

```bash
npx supabase db reset
```

## Migrations

- Migrations are append-only. Do not edit a migration that has been applied.
- Name new files with a timestamp and a short description, for example `20261213000001_add_goal_table.sql`.
- Add or update a test in `supabase/tests/` for every new table, policy, or RPC.
- Enable RLS on every table exposed to the client.
- Write policies for `select`, `insert`, `update`, and `delete` explicitly.

## Security model

- The mobile app uses the anon key only.
- RLS decides what a user can read and write.
- The service-role key is for server-side administration and tests only. It never ships in the app.
- Shared tables must have both a policy and a negative test (a user cannot read another user's rows).

## Test data

Database tests create their own users and rows. Do not depend on production data or real payment notifications.

## Related documents

- [`../docs/architecture/README.md`](../docs/architecture/README.md)
- [`../docs/architecture/sync/`](../docs/architecture/sync/)
- [`../SECURITY.md`](../SECURITY.md)
- [`../docs/operations/ci-cd.md`](../docs/operations/ci-cd.md)
