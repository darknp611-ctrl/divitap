# Pilot redesign: Home and Add expense (Hybrid)

Gate: Phase 3. Nothing in the app changes until the owner approves this pilot.
See it: `pilot-mockup.html` (before screenshots next to the mockups; light/dark and owed/owe/settled switches; tap +).

## v2 (after owner feedback)
Home now follows the owner's reference image: teal-dark surfaces, gradient balance card with "owed / owe" tiles,
dashed Item box, aqua + button and a floating icon-only tab bar. Add expense restyled to match. See spec section 0.
New decision: keep the reference's colours (#5FEAD5 / #49DE82 / #FF6E82) or the earlier brand picks.
The v1 notes below still describe structure and scope.

## v3 (second reference, reference-plus-menu.jpg)
- The + button opens a small menu above it: "Receipt photo" (camera, uses the existing receipt scan) and "Add expense"
  (then the 3 most-used groups/friends, "Just me", "Somewhere else"). The + turns into ×; the screen dims.
- Item box has two empty states: capture off -> "No captured payments yet" + Set up; capture on and nothing new ->
  "All caught up / Listening for new payments".
- The reference's emoji icons (camera, pencil) are drawn as line icons to match the rest of the app.


Home answers three questions in order, without scrolling: where do I stand, with whom, and what happened lately.
The balance card is the one loud thing on the screen, coloured by where you stand. Everything else is calm,
and adding an expense is one thumb tap away from any scroll position.

## Home: before -> after
| Before (light-03-home.png) | After |
|---|---|
| Balance card with a big grey "Sync changes (6)" button inside | Hero card filled green (owed), amaranth (owe) or ink (settled); sync becomes one quiet line in it |
| No add-expense action | Aqua + button bottom right; opens a sheet: 3 most-used groups/friends, "Just me", "Somewhere else" |
| Empty "Item box" fills half the screen | One line "Payments you make can add themselves · Set up" until captures exist; captures appear as rows when they do |
| No people or recent activity | "Balances" (top 3 people, signed and coloured, "owes you"/"you owe"/"settled") and "Recent" (last expenses) |
| "Auto-capture off" in warning orange | Aqua capture pill, the same aqua as captured items |

## Add expense: before -> after
| Before (light-06-add-expense.png) | After |
|---|---|
| 14 currency chips fill the first screen | Large amount at the top; currency is one "CAD ▾" button (list opens on tap; home currency preselected) |
| Group, payer, split as separate chip sections | Three summary rows: With, Paid by, Split, each opening its picker |
| Who owes what unknown until saved | Live preview: Sam +28.20 owes you, Priya +28.20 owes you, You 28.20 your share |
| Save below the fold | "Save expense" pinned at the bottom |

## What the pilot builds (when approved)
1. Tokens: new positive/negative/capture/hero colours (spec 2), type scale (spec 3).
2. New components in packages/ui: HeroBalance, MoneyRow, AddButton + quick-add sheet, CurrencyPicker.
3. HomeScreen and AddExpenseScreen rebuilt with them. Same data, same actions, same testIDs (new elements get new testIDs).
4. "Most-used" = groups/friends with the most expenses in the last 90 days, computed locally.
5. Checks: lint, typecheck, unit tests (MoneyRow sign/label, most-used ranking), then the Home and Add expense
   Maestro flows plus a screenshot pair on your phone, once.

Not in the pilot: other screens, defects D1-D4 (separate small fixes), logo and app icon (unchanged in Hybrid).

## Risks
- The + sheet adds one tap for people who always add to the same group; "used most" puts that group first.
- Green hero fill in light mode is bright; if it feels loud on the phone, the fallback is a pale green card
  with the figure in deep green (#167D3E), same layout.
- Existing Maestro flows tap `group-add-expense-btn`; that button stays, so flows do not break.

## Owner decisions
1. Approve this pilot (or name changes).
2. Aqua: #7DF9FF (used in the mockup) or #1DE9B6.
3. After the pilot: continue screen by screen, or pause and review on the phone first.
