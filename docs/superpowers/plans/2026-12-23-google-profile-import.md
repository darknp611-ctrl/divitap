# Google sign-in, profile, account and CSV import: implementation plan

**Goal:** balance colours and a shorter balance card, Item Box fly-outs, a 24-hour activity list, Google sign-in, an editable profile, email and password changes, and an all-or-nothing CSV import.

**Architecture:** pure rules live in `packages/core` and are written test first. The server gets one migration (19) for profile pictures, profile saving and batch import. Screens only call `repository.ts`.

**Tech stack:** React Native / Expo 58, Supabase, SQLite with SQLCipher, Vitest, SQL tests, Maestro.

## Global constraints

- **Design freeze:** no existing colour, text size, button, chip, animation or layout changes, except those listed here.
- Only two new colour tokens. `packages/ui/src/theme/tokens.ts` is generated, never edited by hand.
- Money is integer minor units. The ledger is append-only. No secrets in git; the Google secret lives only in Supabase.
- `inTransaction` is never nested. No endless `Animated.loop`. Applied migrations are never edited.
- New text goes through `t()` in every language. New controls get a `testID` and an accessibility label.
- New dependencies: `expo-web-browser` and `expo-image-manipulator` only.

## Decisions by the owner (2026-12-23, updated the same day)

1. Google opens in a secure browser tab, using one Web client ID. The built-in account popup is left for later.
2. A split card flies to Groups only once the split is saved, for one-tap and custom splits alike.
3. Each person chooses who sees their picture: only them (the default), their friends and groups, or people they pick. The privacy policy says so.
4. Only the app checks the current password for now. Supabase's own check is decided later, after testing.
5. The two libraries above.
6. The paste-in import inside Groups stays as it is.

## Import mapping

| In the file | In DiviTap |
|---|---|
| The person's own column | Picked in the preview, preselected on a name match |
| Other people | Email match, then exact name; two matches means the person chooses |
| Unmatched names | New placeholder, listed in the preview |
| Two people | That friend's balance |
| Three or more people | A chosen group or a new "Imported" group, 50 people at most |
| Category "Payment" | `SETTLEMENT` |
| "Total balance" | Not imported; used to check the totals |
| Name, amount, currency list | One "Opening balance" entry per person |
| Other currency | `baseCurrency: null`, shown as "not converted" |

Any bad row blocks the import. Exact repeats are skipped. Likely repeats (same date, amount and description) are left out unless ticked.

## Review focus

- A Splitwise file with a wrong or missing "Total balance" row: the preview warns, never guesses.
- The app closes during an import: after a restart either everything is there or nothing is.
- The same file imported twice, or on two phones: no double entries.
- An email-change link that carries a message and no code: shown as "one more step", not "link expired".
- Google sign-in cancelled, or finished after the app was restarted: back to the sign-in screen with no error banner stuck.

## Tasks

### 1. Tokens (Phase 2)
- [ ] Failing contrast test: `balancePositive` and `balanceNegative` reach 4.5:1 on the balance card where the number sits, in both themes.
- [ ] Add `#064E3B` and `#881337` to `design/tokens.json`, run `npm run design:build`, and check that the diff adds only those two names.

### 2. Shared parts (Phase 3)
- [ ] `balanceTone(netMinor)` in core: `positive`, `negative` or `neutral`.
- [ ] `flyPath(from, to)` in `packages/ui`: start and end values for a native transform. `FlyOut` draws the copy; with reduced motion it finishes at once.
- [ ] `TransientTrash`, `PresetAvatar` (12 original drawings), `AvatarPicker`, `GoogleButton` (existing `Button` with an icon). All shown in `DesignPlayground.tsx`.

### 3. Server (Phase 4)
- [ ] Migration 19: private `avatars` bucket (JPEG, 512 KB) with owner-folder policies for read, add, change and delete.
- [ ] `profiles.avatar` (`preset:<n>` or the owner's own path) and `save_my_profile(name, avatar)`, which also renames the caller's own member rows.
- [ ] `import_batch(payload)`, run with the caller's own rights: groups, members, friends and entries in one transaction; a repeat changes nothing.
- [ ] Account deletion also removes the picture.
- [ ] SQL tests: another user and a signed-out visitor cannot read, add, change or delete a picture; one bad row leaves nothing behind; a batch cannot write into someone else's group.

### 4. Phone side (Phase 4)
- [ ] `parseImportFile`, `planImport` in core, with the mapping above.
- [ ] `importLocally(plan)`: one local transaction and one `import_batch` outbox item; later edits wait for it.
- [ ] `signInWithGoogle`, `changeEmail`, `changePassword`, `hasPasswordLogin`, `saveProfile`, `uploadAvatar`.
- [ ] `parseAuthUrl` understands the email-change message.

### 5. Screens (Phase 5)
- [ ] Home: colour, card padding (about 256 to 195 high), fly-outs, `withinLast24h`, compact empty state.
- [ ] Sign In: Google button on sign-in and create.
- [ ] Settings: pen and profile sheet, Manage Account forms, Import Data, Need Help placeholder, sample data button and `demoData.ts` removed.
- [ ] Privacy policy: Google sign-in and profile pictures.

### 6. Checks (Phases 6 to 8)
- [ ] Layout audit in both themes. `Need Help` is a deliberate placeholder.
- [ ] Before and after screenshots of every main screen.
- [ ] Lint, types, unit, Kotlin, SQL and access-rule tests, all Maestro flows, APK, then the owner's phone.
