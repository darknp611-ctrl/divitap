# Redesign traceability

Tests: `npm run lint`, `npm run typecheck`, `npm run test` (110 pass), `npm run docs:check`, DB tests in CI. No Maestro run yet; no screenshot evidence committed yet.

| Requirement | Files | Tests | Visual evidence | Status |
|---|---|---|---|---|
| DOC-001/002/004/006/007/008 | `screens/HomeScreen.tsx`, `data/categories.ts`, `utils/money.ts` | `utils/__tests__/money.test.ts` | none committed | done / partial |
| DOC-009/010/012 | `screens/GroupsScreen.tsx`, `screens/FriendsScreen.tsx`, `components/LetterAvatar.tsx` | none new | none | partial |
| DOC-014 | `screens/AddExpenseScreen.tsx` | detectCategory tests | none | done |
| DOC-015 | `components/BottomNav.tsx` | Maestro not run | none | done |
| DOC-016 | `screens/PersonalSpacesScreen.tsx`, `utils/categoryShares.ts`, `design/tokens.json` (mint, chartSecondary) | `utils/__tests__/categoryShares.test.ts`; `.maestro/phase2_budgets_recurring.yaml` updated for tabs | none | done, unverified on device |
| DOC-003 | `screens/CaptureOnboardingScreen.tsx` | none | phone screenshot not saved | done |

Backend: no new Supabase migrations in this PR. Candidates (DOC-017 rates, DOC-018 capture delete) need your approval before drafting; nothing was applied to the hosted project.
