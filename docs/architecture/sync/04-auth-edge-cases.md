# Design 4: password reset and auth edge cases

> `App.tsx` line numbers below are from when this was designed. That code is now in `apps/mobile/src/app/`: `useAppData.ts` (refresh and sync), `useAppLinks.ts` (links) and `useAppActions.ts`.

Status: reviewed (2 reviewers), findings resolved. Approved by the owner 2026-12-12.

## Problem (verified in code)
- `resetPasswordForEmail(email)` sends no `redirectTo`; the link opens the Supabase Site URL.
  `detectSessionInUrl` is false and the deep-link handler (`openCaptureUrl`, `App.tsx:405`, listeners
  at 413-414) reads only capture ids. A reset cannot be finished in the app.
- With email confirmation on (hosted default) `signUp` returns `session: null`; `AuthScreen`
  (137-143) ignores it and returns as if signed in.
- Expired session: nothing tells the user; uploads silently stop.
- Auth errors show raw English `e.message` (`AuthScreen.tsx:145, 175, 195`), against the i18n rule.

## Design
- **PKCE:** set `flowType: 'pkce'` in `getSupabaseClient`. Stored sessions in SecureStore are
  unaffected (flowType only changes new redirects). Links sent before the update carry fragment
  tokens and land in the error path below.
- **Redirects:** `resetPasswordForEmail(email, { redirectTo: 'divitap://reset-password' })` and
  `signUp(..., { emailRedirectTo: 'divitap://auth-callback' })`. Add `divitap://auth-callback` to
  `supabase/config.jsonc` and both URLs to the hosted dashboard checklist in `docs/operations/release.md`.
- **Parser** `parseAuthUrl(url)` next to `parseCaptureIdFromUrl` (`App.tsx:134`):
  - `{ kind: 'code', flow: 'reset' | 'confirm', code }` when a `code` query param is present;
  - `{ kind: 'error', reason }` when `error` / `error_code` appear in the query **or the fragment**
    (Supabase sends expired links as `error_code=otp_expired`, without a code);
  - `null` otherwise (capture links keep their own parser).
- **Handler:** codes already handled are remembered in a ref, so `getInitialURL` on remount does not
  re-exchange a used code. If a different user is already signed in, ask "Sign out of <email> and
  continue?" before `exchangeCodeForSession`. Errors and failed exchanges show "This link has
  expired or was opened on another phone. Request a new one on this phone." with a button to the
  forgot-password form. This message also shows when no backend is configured.
- **Set-new-password screen** (`setPassword` route): one password field, `auth.updateUser`. Length
  and complexity checks move from `AuthScreen.tsx:79-80` into one shared helper; the client rule
  (8 characters) is stricter than the server minimum (6) and is the one users see. Leaving the screen
  without saving keeps the user signed in; that is acceptable.
- **Email confirmation:** no session after sign-up → "Check your email" state naming the address,
  "Resend email" (`auth.resend`) and "Back". Confirmation link uses the same code exchange.
- **Expired session:** `onAuthStateChange` listener. A `userInitiatedSignOut` ref is set before
  `signOut()` and account deletion; `SIGNED_OUT` without it shows "You were signed out. Sign in to keep
  syncing." in Settings. Never shown to someone who was never signed in.
- **Error text:** map after the call, no NetInfo: network failures → "No connection. Try again when
  you're online."; `invalid_credentials`, `over_email_send_rate_limit`, `weak_password`,
  `otp_expired` → i18n keys. Raw `e.message` is no longer shown.
- **Limit (accepted):** with PKCE the link works only on the phone that asked. The reset-sent and
  check-email screens say "Open the link on this phone."
- All new strings in `src/i18n`, sentence case; every new control has a testID. URLs and codes are
  never logged (`divitapCapture` debug log included).

## Tests
- unit: `parseAuthUrl` for code (reset, confirm), error in query, error in fragment, capture link, junk.
- unit: error mapping for each listed code and a network failure.
- unit: sign-up with `session: null` yields the check-email state.
- Maestro (no backend): open `divitap://reset-password#error_code=otp_expired` → expired-link message.
- Manual on the hosted project: full reset and confirmation round trip, recorded in
  `docs/engineering/manual-test-checklist.md` (local config has confirmations off).

## Play / privacy
No new permissions; custom scheme with PKCE needs no App Links.

## Implementation notes
- `parseAuthUrl`, `authErrorKey` and the shared `checkPassword` rule live in `packages/core/src/authLinks.ts`.
- Deviation: the "Sign out of <email> and continue?" question shows whenever someone is signed in, since a
  link does not say whose it is before the exchange (marked `shortcut:` in `App.tsx`).
- Account deletion now ends the session as a user sign-out, so it never triggers the "You were signed
  out" notice.
- Not unit-tested: the sign-up `session: null` → "Check your email" branch lives in `AuthScreen`, which
  has no component test setup; it is covered by step 4 of `docs/engineering/manual-test-checklist.md` §7.

