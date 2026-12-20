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
