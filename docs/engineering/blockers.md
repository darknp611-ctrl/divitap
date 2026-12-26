# Blockers

- **iOS has never been built.** It needs a Mac with Xcode; the Swift files are read and edited but not compiled.
- **Owner-only settings:** GitHub branch protection, secret scanning and private vulnerability reporting; Supabase dashboard sign-in settings; the support email in `docs/legal/`.

## Resolved
- **BLOCKER-1 (`divitap_test` Emulator Boot Timeout Under Low Free RAM):** Resolved after stopping local Supabase (`npx supabase stop`); `scripts/e2e.ps1` booted `divitap_test` and passed `3/3` Maestro flows (`capture_smoke`, `smoke_settings`, `theme_smoke`).
