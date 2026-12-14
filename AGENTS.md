# DiviTap: agent rules (read every session; keep short)
## Product
Free expense-sharing app (Splitwise-style) with automatic payment capture. Android first, iPhone later. Spec: docs/product/spec.md. Roadmap: docs/product/roadmap.md. Design: docs/design/design-system.md. Current state: docs/engineering/handoff.md. Read docs/engineering/handoff.md first, then only files you need.
## Stack
React Native + TypeScript; native Kotlin (Android capture); Swift (iOS, Phase 3); local SQLite (local-first); Supabase (Postgres, Auth, RLS, Edge Functions). Money/split logic in packages/core (pure TypeScript, no UI imports).
## Non-negotiables
- Money = integer minor units + ISO currency code. No floats.
- Ledger is append-only: edits and deletes are new records. Never overwrite history.
- Unconfirmed captures stay on-device. Raw notification text is discarded after parsing; never stored or uploaded.
- A capture never creates a shared debt without user confirmation.
- No secrets in git. Service-role key never in the app. Only .env.example.
- Original name, design and assets. Do not copy Splitwise code, text or visuals.
- Never delete or weaken a failing test. Never claim it works without running it.
## Working loop (every task)
1 Plan in 10 lines or fewer. 2 Smallest change. 3 Tests alongside. 4 Run lint, typecheck, unit tests. 5 Commit (conventional commits) and push. 6 Append docs/engineering/progress-log.md and update docs/engineering/handoff.md. Prefer small diffs.
## Testing rules
- Every interactive UI element has a stable testID/accessibilityLabel for Maestro.
- E2E flows live in .maestro/ and run on the divitap_test emulator. Run relevant flows before committing UI changes.
- Fake payment notifications are injected with adb cmd notification post. Debug builds may add that test package to the capture allowlist; never in release builds.
- Never claim a real wallet payment works unless the human verified it via docs/engineering/manual-test-checklist.md.
## Design & Safety
- All styling comes from design tokens (`design/tokens.json` -> `packages/ui/src/theme/tokens.ts`; see `docs/design/design-system.md`). No hardcoded colors, font sizes or spacing in screens.
- Non-destructive edits only (merge, never overwrite/reset); max 2 attempts per error then log to `docs/engineering/blockers.md` and move on.
## Quota safety
Update docs/engineering/handoff.md after EVERY task. If the user says quota is low, or the session is very long, stop and run /checkpoint.
## Stop gates
At the end of each phase run /gate, report honestly, and wait for my approval.
