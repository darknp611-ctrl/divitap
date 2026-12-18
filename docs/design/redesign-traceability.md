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
