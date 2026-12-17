# HTML UI redesign: checklist and decisions

Sources (owner, 2026-12-16/17): change log `.docx`, 11 HTML mockups, 42 screenshots (PDF, same screens as the HTML).
HTML = visual source of truth. Word doc = requirements. Status is updated as work lands; "done" means built and checked, not planned.

## Screens (HTML -> app)
| # | Mockup | App file | Status |
|---|--------|----------|--------|
| 1 | home | `screens/HomeScreen.tsx` | done (visual not yet checked on device) |
| 2 | add_expense (+ category, currency sheets) | `screens/AddExpenseScreen.tsx` | done: recoloured; category picker sheet (all 7 groups) and keyword auto-pick; not checked on device |
| 3 | groups (+ New Group, Join sheets) | `screens/GroupsScreen.tsx` | partial: letter avatars on stable colours, mockup row/quick-add look; sheets restyled via shared BottomSheet |
| 4 | group_detail (4 tabs, settle sheet) | `screens/GroupsScreen.tsx` | partial: aqua balance box and cards; existing 4 tabs kept; Settle flow is the existing settleUp route |
| 5 | friends (+ Add Friend sheet) | `screens/FriendsScreen.tsx` | partial: letter avatars, mockup row look |
| 6 | friend_detail (2 tabs, settle sheet) | `screens/FriendsScreen.tsx` | partial: aqua balance box; app already had Ledger / Profile tabs |
| 7 | expense_detail (expense and settlement modes) | `screens/ExpenseDetailScreen.tsx` | partial: restyled (letter avatars, large amount); still a full screen, not a bottom sheet |
| 8 | payment_capture_privacy (4 steps) | `screens/CaptureOnboardingScreen.tsx` | done: progress bar, numbered steps (not checked on device) |
| 9 | shared: floating pill bottom bar, tokens, fonts | `components/BottomNav.tsx`, `packages/ui` | done: Button, Card, Chip, Input, BottomSheet, ScreenHeader restyled |

## Change-log requests 1-21
Home: 2 swipe cards, 3 Auto-capture permission screen, 4-7 Split menu (header, saved groups, Custom Split to Add Expense), 8 card animation.
Other: 9-14 Groups/Friends tabs, letter icons, sheets, quick-add "+"; 15-17 detail pages, expense detail; 18-19 navigation; 20 blue balance box; 21 Settle Up to zero.
Fix list from the doc (Split action, + Alert banner, Scan receipt, currency conversion, live data, Restore duplicates, wait count, Trash button, toasts) is worked through with each screen.

## Conflicts and decisions
- Mockup shows an "Owner" member role and "Import CSV (Splitwise Format)": **not copied**. Groups have equal rights and the competitor name is removed from the product (owner, 2026-12-17).
- Mockups are static samples (fixed CAD, fixed names): the app keeps **live data**; mock values only fill empty states where the doc asks.
- Mockup is dark-only (#090B0E); app currently has light and dark. Decision recorded when the theme change lands.
- Fonts (Inter, Plus Jakarta Sans, Fira Code) and Material Symbols are not bundled yet; bundling needs new packages and is listed in the PR.
- Backend dependencies (conversion rates, quotas, friend claim) stay stubs; nothing is faked as working.
