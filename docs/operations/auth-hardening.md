# Auth hardening and dependency audit

Local settings below come from `supabase/config.jsonc` (the local stack). **The hosted project has its own dashboard settings; W5 could not read them.** Treat the "Hosted action" column as a checklist to confirm in the dashboard.

| Area | Local config / code today | Hosted action (user, dashboard) |
|---|---|---|
| Admin account MFA | n/a | Turn on 2FA on the Supabase account, GitHub account, Expo account and Google Play Console account (authenticator app, save recovery codes offline). These four accounts control the product; this matters more than end-user MFA. |
| End-user MFA | Not offered; out of scope for a free expense app | Optional later |
| Email confirmation | `enable_confirmations = false` locally | Must be **on** on hosted (release.md already says so) |
| Password length | `minimum_password_length = 6` locally | Raise to 8+ on hosted (Auth > Providers > Email) |
| Session lifetime | `jwt_expiry = 3600` (1 hour), refresh-token rotation on, reuse interval 10 s | Keep. Refresh tokens are long-lived by default; use "time-box sessions" only on a paid plan if wanted (check current Supabase plan) |
| Session storage in app | `secureAuthStorage` (secure store), `persistSession`, `autoRefreshToken` (`apps/mobile/src/data/supabaseClient.ts`) | OK |
| Redirect URLs | `divitap://reset-password`, `divitap://auth-callback` (+ local test URL) | Hosted list must contain only the two `divitap://` URLs and the real Site URL; remove any localhost entry |
| Sign-up | open (`enable_signup = true`) | Keep open; rate limits protect it. Consider CAPTCHA only if abuse appears |
| Rate limits | defaults in config `rate_limit` | Check Auth > Rate limits on hosted |

## Anon-key usage audit
- One client, `apps/mobile/src/data/supabaseClient.ts`, reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`; no other file builds a client.
- The anon key is public. What protects data is RLS: `rls_structural_audit_test.sql` proves signed-out (`anon`) callers hold no table privilege and may run only `get_readonly_balance_link` plus three pure helpers.
- Service-role key: not referenced in app code. `grep service_role` hits only docs, the CI test script (role stub) and local config comments.
- Risk to remember: `get_readonly_balance_link` is callable by anyone who has a token; tokens are stored in plaintext (see `db-audit.md` finding 1) and can be revoked/expire.

## Dependency audit (`npm audit`, 2026-12-20; no `audit fix` run)
Result: 7 vulnerabilities, all **moderate**, 0 high, 0 critical.
- `css-what` (2.0.0 to 8.0.0) through `css-select` -> `react-native-svg` -> `lucide-react-native`. Parser ReDoS class; the packages only render icons from fixed SVG built into the app, not user text. Low practical risk.
- `minimatch` (7.0.0 to 11.0.7) inside `@expo/fingerprint` -> `expo`. Build-time tool, never in the shipped app.
Action: none now. Re-run `npm audit` before each release; apply fixes via normal Expo SDK upgrades, not `npm audit fix` (it can force breaking major bumps).
Not run: audit of `apps/mobile/modules` native Kotlin dependencies (Gradle); CodeQL runs in CI.
