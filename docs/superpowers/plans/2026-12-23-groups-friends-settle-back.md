# Groups, Friends, Settle Up and Android back: implementation plan

**Goal:** currency symbols, editable groups, CSV export, a reusable balance link, slide to settle, a simpler Settle Up, friend-only Add Expense and Settle Up, and an Android back gesture that never closes the app by surprise.

**Architecture:** pure rules live in `packages/core`, written test first. Shared controls live in `packages/ui`. Screens only call `repository.ts`. The server gets one migration (20) for private group photos.

**Tech stack:** React Native / Expo 58, Supabase, SQLite with SQLCipher, Vitest, SQL tests, Maestro.

## Global constraints

- **Design freeze:** no existing colour, text size, button, chip, animation or layout changes, except those listed here. Home and every other Add Expense entry point stay as they are.
- `packages/ui/src/theme/tokens.ts` is generated, never edited by hand. A new token only if the slide fails contrast with existing ones.
- Money is integer minor units. The ledger is append-only: a wrong settlement is corrected by a new record.
- `inTransaction` is never nested. No endless `Animated.loop`. Applied migrations are never edited.
- New text goes through `t()` in every language. New controls get a `testID` and an accessibility label.
- New dependencies: `react-native-gesture-handler`, `expo-clipboard` and `expo-sharing` only. No Reanimated: gesture-handler 3.3 has only `ReanimatedSwipeable`, so the slide uses its pan gesture with `Animated`.

## Decisions by the owner (2026-12-23)

1. The Balances tab has one row per other member, showing what is directly between you and them. Payments between two other people are no longer listed there; Settle Up can still record them.
2. Sliding on a friend settles the whole total, shared groups included: one record per place the debt sits, saved together or not at all.
3. The balance link card is built, but links are not shared until the owner has a web address and a page there.
4. The three libraries above, and migration 20 on the hosted project once its tests pass.

## Rules

| Topic | Rule |
|---|---|
| Symbols | Opt-in on Groups and Friends. CAD, USD and AUD show `$`; MXN stays `MX$` (a peso). Pickers keep the code beside the symbol. |
| Group icon | Circle 52 to 56 with a larger letter, on Groups and Friends alike. Friend rows take the Groups padding (12) and gap (12). |
| Group edit | Any active member. Name is trimmed, 1 to 80 characters. The icon is saved in the existing `groups.logo`: `icon:<n>` or `<group id>/g<0-9>.jpg`. The app ignores any other value, and any path of another group. |
| Group photo | Square JPEG, 512 px at most, private bucket, members only. Needs sign-in and a group that is already uploaded. Icons work offline. |
| CSV | Date, Description, Category, Paid by, Amount, Currency, one share column per person, then balances. Text starting with `=`, `+`, `-`, `@`, tab or return is made safe. File `<slug>-expenses-YYYY-MM-DD.csv`; no active expense means a message and no share sheet. |
| Balance link | Reuse the newest link of the group that is not off and is under 30 days old (the server's limit), and refresh its balances. Shown until `shownAt + 5 min`; timer cleared on unmount. Hiding never changes the server. Creating needs sign-in. |
| Slide | Left to right, `activeOffsetX` 15, fails on vertical movement, ignores touches that start in the left edge zone. Off at zero. Screen readers get a "Settle up" action. |
| Settle amount | Per currency, never converted. One unsettled currency: confirm saves the exact amount. Several: confirm opens Settle Up, filled in. |
| Settle Up | One search bar for currency, one for each person with a sliding member bar. Tap again deselects. The same person on both sides is blocked. A friend's sheet is strictly the two of you. |
| Back | Sheet or bar, then previous screen, then open group or friend, then Home, then exit. The first-run guide has no Home behind it, so back exits. |

## Tasks

1. **Core, test first.** `pairwiseByCurrency` and `settlementPlan` (one entry per place and currency), `groupCsv`, `csvFileName`, `reusableLink`, `linkVisible`, `parseGroupLogo`, `cleanGroupName`, `searchCurrencies`, `backAction`.
2. **Shared controls** in `packages/ui`: currency search bar, member picker, slide-to-settle row, symbol option on `Amount`. Shown in `DesignPlayground.tsx`.
3. **Data.** Local `logo` column by safe `ALTER`, pulled and uploaded with group edits; `appendLocalLedgerEntries` (one transaction); link reuse and refresh; group photo upload.
4. **Server.** Migration 20: private `group-photos` bucket and member-only policies. SQL tests: member, outsider, former member, signed out, wrong path.
5. **Groups screen**, then **Friends screen**, **Settle Up**, **Add Expense** (friend entry only), then **back** in `App.tsx` (one listener, registered once, so open sheets always answer first).
6. **Clean up.** Remove the paste-in CSV import from Groups with code only it used; Settings > Import Data stays.

## Tests to change because the control is gone

| File | Change |
|---|---|
| `phase1_splits_and_ledger.yaml`, `sync1_identity_link.yaml`, `sync2_invitations.yaml` | `group-transfer-*` tap becomes a slide and a confirmation |
| `phase2_budgets_recurring.yaml` | `balance-link-revoke-0` becomes Copy |
| `phase2_import_i18n.yaml` | group paste-in import becomes Export CSV with an empty group; language checks stay |
| New `back_navigation.yaml` | sheet, detail, tab, Home, exit |

## Review focus

- A double tap on the settle confirmation: one settlement, never two.
- A friend owed in one group and owing in another: every place ends at zero and the confirmation shows the net.
- Two friends with the same name: the confirmation names each group, so a wrong match is visible.
- A yen or dinar debt: exact amount with the currency's own decimals.
- Leaving a group while its link timer runs: no crash, no late update.
- Back pressed twice quickly while a sheet closes: the sheet, then the screen, never the app.
