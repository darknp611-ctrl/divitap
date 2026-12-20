# Redesign traceability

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

## Premium and paywall (W8): no visual reference

No HTML or screenshot reference exists for these; they are built from `docs/design/design-system.md` tokens and existing components (Card, Banner, Button, ListItem).

| ID | Screen / element | Source | Status |
|---|---|---|---|
| PAY-001 | Paywall screen: Free vs Premium table built from `LIMITS`, feature rows, Upgrade, Restore purchases, Close | none (no visual reference) | built; not checked on a device |
| PAY-002 | Settings "DiviTap Premium" card with View button | none (no visual reference) | built; not checked on a device |
| PAY-003 | Home banner "captured payments limit reached" with Upgrade | none (no visual reference) | built; not checked on a device |
| PAY-004 | Insights monthly-trend chart replaced by an Upgrade card on Free | none (no visual reference) | built; not checked on a device |
| PAY-005 | AdSlot placeholder ("Ad space", dashed box) on the paywall for a Free manual-entry lockout | none (no visual reference) | built; no ad SDK |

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