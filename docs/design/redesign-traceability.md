# Redesign traceability

> The screenshots named here (`docs/design/redesign-evidence/`) were removed on 2026-12-24 to keep the repository small. They are still in git history.

Tests: lint, typecheck, 110 unit tests, docs:check, DB tests in CI (green on #11 before this branch). Maestro on a Galaxy Tab S10 Lite (SM-X400, Android 16, debug arm64): group2_home_redesign, phase1_navigation_smoke, phase2_budgets_recurring, phase1_personal_and_privacy passed (exit 0). smoke_settings fails: it asserts text from stock Android Settings that Samsung One UI lacks. Others not run. Evidence: `docs/design/redesign-evidence/home`, `personal` (tablet screenshots, not compared pixel-by-pixel against the HTML).

| Requirement | Files | Tests | Visual evidence | Status |
|---|---|---|---|---|
| DOC-001/002/004/006/007/008 | `screens/HomeScreen.tsx`, `data/categories.ts`, `utils/money.ts` | `utils/__tests__/money.test.ts` | none committed | done / partial |
| DOC-009/010/012 | `screens/GroupsScreen.tsx`, `screens/FriendsScreen.tsx`, `components/LetterAvatar.tsx` | none new | none | partial |
| DOC-014 | `screens/AddExpenseScreen.tsx` | detectCategory tests | none | done |
| DOC-015 | `components/BottomNav.tsx` | Maestro not run | none | done |
| DOC-016 | `screens/PersonalSpacesScreen.tsx`, `utils/categoryShares.ts`, `design/tokens.json` (mint, chartSecondary) | `utils/__tests__/categoryShares.test.ts`; `.maestro/phase2_budgets_recurring.yaml` updated for tabs | none | done, unverified on device |
| DOC-003 | `screens/CaptureOnboardingScreen.tsx` | none | phone screenshot not saved | done |

Backend: no new Supabase migrations in this PR. Candidates (DOC-017 rates, DOC-018 capture delete) need your approval before drafting; nothing was applied to the hosted project.

Change after review: `+ Alert` button and its simulation removed from Home (user request); the `+` button sits at bottom 88 (was 104). DOC-008 changes to: Scan receipt only.

Motion and patterns added: Home trash button is grey when empty and red when it holds items, with a bounce when a payment is ignored; Add Expense has a round category button (icon and colour follow the detected category, e.g. Walmart gives Groceries, until you pick one by hand) and the cards slide in one after another; all skipped under reduced motion. Not yet checked on a device.

Premium pass (glass bottom bar with sliding pill, ambient backdrop, raised tilting hero cards, count-up balances, see-through cards) checked on the tablet (SM-X400, debug arm64). Evidence: docs/design/redesign-evidence/home (home, quick-add, groups, friends), personal, add-expense (round category button, 'Walmart' picks Groceries). Maestro: group1_onboarding_auth, phase2_import_i18n, capture_prepare, group2_home_redesign, phase1_navigation_smoke pass. phase1_splits_and_ledger step fixed, not rerun. capture_smoke and sync1_identity_link fail for environment reasons (no notification access / no local Supabase). A light system navigation strip appeared at the bottom on this device; not caused by the app code.

## W1 leftovers verified on device (2026-12-20)

Tablet: Galaxy Tab S10 Lite (SM-X400), debug build of the combined branch, animations off for Maestro only, restored to 1.0 afterwards.

- Capture to trash to permanent delete: fake payment posted with `adb cmd notification post`, shown in the Item box, Ignore moves it to the Trash bin (badge turns red), Delete removes it, and after a force-stop and relaunch it does not come back (w1/01 to w1/05).
- Plus menu opens Add Expense and Scan receipt (w1/06). Add Expense currency picker lists 14 currencies (w1/08).
- Get today's rate: with USD chosen the button filled 1443700 micros and showed 'Today's reference rate: 1 USD = 1.4437 CAD' (w1/10). The call needs network and sends only the two currency codes.
- Maestro, previous APK, animations off: 12 flows passed, capture_prepare and capture_smoke passed after allowing the listener with adb. Not run: sync1, sync2, smoke_settings (need local Supabase or a signed-in state), phase3_ios (iOS).
- Not done: pixel comparison against the HTML, 360x640 and other sizes.

### Combined build (w-test: W2 Personal v2, W3 Settings, W6, W8) on the tablet, 2026-12-20

- Personal and Settings render from the new mockups (w2w3/01, w2w3/02). Maestro: 11 flows pass (auth_link_expired, friends_remove, group1, group2, phase1 x3, phase2 x2, phase4, theme_smoke). Not run: capture_smoke on this build, sync1, sync2, smoke_settings, phase3_ios.
- Two flows were changed for intended behaviour, not weakened: phase2_budgets_recurring scrolls DOWN to the tabs (the richer Personal page moved them below the fold); phase4_insights_modes_digest now asserts the locked trend card and its upgrade button, because the trend chart is a Premium feature (W8).
## Premium and paywall (W8): no visual reference

No HTML or screenshot reference exists for these; they are built from `docs/design/design-system.md` tokens and existing components (Card, Banner, Button, ListItem).

| ID | Screen / element | Source | Status |
|---|---|---|---|
| PAY-001 | Paywall screen: Free vs Premium table built from `LIMITS`, feature rows, Upgrade, Restore purchases, Close | none (no visual reference) | built; not checked on a device |
| PAY-002 | Settings "DiviTap Premium" card with View button | none (no visual reference) | built; not checked on a device |
| PAY-003 | Home banner "captured payments limit reached" with Upgrade | none (no visual reference) | built; not checked on a device |
| PAY-004 | Insights monthly-trend chart replaced by an Upgrade card on Free | none (no visual reference) | built; not checked on a device |
| PAY-005 | AdSlot placeholder ("Ad space", dashed box) on the paywall for a Free manual-entry lockout | none (no visual reference) | built; no ad SDK |
## W2 Personal (reference: design/reference/divitap_personal_v2.html)

Rebuilt section by section from the v2 mockup. Nothing here has been run on a device or emulator; only lint, typecheck and unit tests ran. The existing app theme is used, so colours follow tokens rather than the mockup's hex values.

| ID | Mockup element | Status | Notes |
|----|----------------|--------|-------|
| PER-001 | Header, month selector dropdown | Done | `personal-month-picker-btn` opens a 12-month menu (`personal-month-option-*`); prev/next arrows kept. Subtitle line added. |
| PER-002 | Profile pills: All Profiles + profiles + add button | Done | `personal-space-chip-all`, `personal-space-chip-*`, `personal-quick-new-space-btn`. Default selection is the first profile, not All, so existing Maestro flows still find the add-entry form. |
| PER-003 | Create Personal Profile card (name, purpose, Debt Account) | Done | Inline card as in the mockup, not a modal. Currency is the home currency (the mockup has no currency field). Replaces the New Space tab; `personal-new-space-input`, `personal-create-space-btn` kept. |
| PER-004 | True Monthly Outflow hero (total, Total Spent, To Route / All Routed) | Done | `personal-outflow-*`. All Profiles adds routed, non-debt profiles in the home currency; unrouted items are excluded. The mockup's split bar shows full width for non-debt views, as here. |
| PER-005 | Debt hero: Outstanding, Brought forward, Paid this month, New charges, Settle Balance (amount), feedback | Done | `personal-debt-*`. Brought forward carries across months. |
| PER-006 | Capture Payment row: amount, auto-category button, merchant, "General (Auto)" / "Auto-detect ready", Capture Payment | Done | `personal-capture-*`. Saves to the routing inbox with no profile (`local_pending_payments`). Detection reuses the app's category list (`detectCategory`). The older detailed Add Personal Expense form stays under the Entries tab. |
| PER-007 | Category picker sheet | Done | `personal-category-sheet`, `personal-category-pick-*`; reuses the Add Expense category list and orb. |
| PER-008 | Where it went donut + legend + "Tap chart for detailed report" | Done | Existing donut card; tap opens the report. Debt view shows Paid vs Outstanding. Colours come from the theme's category tones, not the mockup's custom palette. |
| PER-009 | Spending Report sheet (tiles, breakdown bars, top merchants; debt report) | Done | `personal-report-*`. The debt report shows the four tiles only; the mockup's charge and settlement lists are not reproduced. |
| PER-010 | Captured Payments · Route to Profile inbox | Partly | Unrouted items with a profile picker and Confirm (`personal-route-*`); count chip. Only same-currency profiles are offered. Routed items are not listed or re-routable (history is append-only). The mockup picks a profile from a select that applies at once; here it needs Confirm. |
| PER-011 | Recent Activities · profile | Done | `personal-recent-*`; month-scoped, newest first, first 10 shown, count chip, "Debt charge" and "Paid from" tags. |
| PER-012 | Settle Debt Balance sheet (Amount, Paid from, Settle Full / Partial) | Done | `personal-debt-*`; paid-from (Cash, Debit, Interac e-Transfer, Other) is stored on the payment (`paid_from`). The amount field starts empty rather than prefilled. |
| PER-013 | Bottom navigation | Not changed | Already the app's own bar. |

## Settings screen (W3): rebuilt from `design/reference/divitap_settings.html`

Most of the structure already existed (profile card, sections, theme previews). This pass adds the header Sign in shortcut, animated expand/collapse, and splits the screen into `components/settings/*`. Nothing was checked on a device.

| ID | Mockup detail | Status |
|---|---|---|
| SET-001 | Header "Sign in" pill (first name once signed in) added as `settings-signin-btn`; opens the same auth screen as Sign In / Create | built |
| SET-002 | Expand/collapse: sections animate with `LayoutAnimation` (skipped under reduced motion). The mockup's 0fr-to-1fr grid height transition and 180 degree chevron rotation are not reproduced; the chevron swaps up/down instead (no CSS grid in React Native) | partial |
| SET-003 | Mockup is a light aqua glass look (blurred cards, gradient hero, fixed fonts in px). Cards, hero and pills use theme tokens (light and dark); backdrop blur and exact gradients and shadows are not reproduced | partial |
| SET-004 | Plus Jakarta Sans font from Google Fonts: not loaded; app font tokens are used | not reproduced |
| SET-005 | Channel list rows use the shared `Toggle` (system switch), not the mockup's custom 40x22 pill toggle | partial |
| SET-006 | Status bar strip (clock, 5G, battery) and bottom dock in the mockup are device/app chrome; the real status bar and `BottomNav` are used | not applicable |
| SET-007 | Mockup Sign-in and Create-account pages (mock localStorage login, terms, password eye) are not part of this task; the real Auth screen is unchanged | out of scope |
| SET-008 | Hero "waiting to sync" chip is hidden at 0; the mockup always shows it. Online dot pulses only while capture is on | kept existing behaviour |
| SET-009 | Account & Sync card is always open (as in the mockup); "DiviTap Premium" (W8) and "Report a bug" (W6) are additions not in the mockup and are kept | kept |
| SET-010 | Mockup subtitles truncated with "..." are real ellipsis (`numberOfLines`), not fixed text | done |
