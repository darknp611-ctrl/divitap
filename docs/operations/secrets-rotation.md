# Secrets inventory and rotation

Rule: no secret in git (only `.env.example`). The service-role key never ships in the app. `.env` and `.env.*` are git-ignored.

| Secret | Where it lives | Public? | Rotate when | How |
|---|---|---|---|---|
| Supabase anon key (`EXPO_PUBLIC_SUPABASE_ANON_KEY`) | App bundle, EAS environment variables | yes, by design; safe only because of RLS | RLS bypass found, or key sprayed in abuse | Dashboard > Settings > API (regenerate/JWT secret rotation), update EAS env, publish an OTA update and a new build; old builds stop working until updated |
| Supabase URL | same | yes | Project migrated | Same as above |
| Supabase service-role key | Nowhere in the repo or app. Only in the dashboard / a local shell if you run admin scripts | **no** | Immediately if ever pasted in chat, git or a log; otherwise yearly | Rotate in the dashboard, check no file contains it (`git log -S` and a grep) |
| Database password / `DIVITAP_DB_URL` | Your shell for `scripts/db-backup.ps1` only | no | After any backup machine is lost, or yearly | Dashboard > Settings > Database > reset password; re-set the env var |
| Expo / EAS token | Your Expo login; CI secret `EXPO_TOKEN` if used | no | Leaves a device, or yearly | expo.dev > Access tokens; update GitHub secret |
| Android upload keystore | Held by Expo (EAS credentials) | no | Play asks, or key leaked | Follow Play "upload key reset" via EAS credentials |
| GitHub personal tokens / CI secrets | GitHub settings | no | Yearly, or on any leak | Regenerate and update |

## Leak response (any secret)
1. Rotate first, investigate second.
2. Search history: `git log -S "<fragment>" --all` and a repo grep; if found in git, rotating is still required (removal does not un-leak).
3. Check Supabase logs for use of the old key; check that nothing odd was written to `audit_log`.
4. Note date and cause in `docs/product/decisions.md`.

## Checks
- Before each release: grep the repo for `service_role` and for long JWT-looking strings; CodeQL runs in CI (`codeql.yml`) but is not a secret scanner. Turn on GitHub secret scanning for the repo if it is available on the plan.
- The anon-key use in the app is a single client (`apps/mobile/src/data/supabaseClient.ts`) reading `EXPO_PUBLIC_*` variables.
