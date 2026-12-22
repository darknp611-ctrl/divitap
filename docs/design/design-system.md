# DiviTap Design System

> **Partly out of date (2026-12-22):** the app now uses the aqua palette and the "D" mark. `design/tokens.json` is the source for colours; the ink-blue and "J" passages below are the earlier design. Spacing, type and touch-target rules still apply.

## Principles
- **Tone:** Calm, trustworthy, friendly money app — clean light and dark surfaces, tabular amounts, minimal borders and subtle elevation, 16px rounded corners.
- **Capture-first Home:** Item box sits on top so unconfirmed payment captures are one tap away (`Personal`, `Split`, `Ignore`), followed by a balance summary and a prominent Add Expense action.
- **Accessibility:**
  - Minimum **48dp** touch targets on buttons, chips, inputs, list items, and toggles.
  - **WCAG AA** contrast (`>= 4.5:1`) for every text/fill pair in `packages/ui/src/__tests__/wcag.test.ts`, in light and dark.
  - Never rely on color alone: always include `"owes you"` / `"you owe"` or explicit `+` / `−` signs with tabular numbers (`tabular-nums`).
  - Respects OS font scaling and reduced-motion preferences (`AccessibilityInfo.isReduceMotionEnabled`).
- **Token-only Styling:** `design/tokens.json` is the single source of truth. Run `npm run design:build` to generate `packages/ui/src/theme/tokens.ts`. Hardcoded hex colors and magic numeric `fontSize` values in `apps/mobile` screens are blocked by automated tests.

## Direction (replaces the earlier six-color palette and Palette A/B wireframes)
- **Product:** a free expense-sharing app that catches a payment the moment it happens and helps you split it.
- **Character:** calm, exact, a little warm.
- **World:** a ledger. Paper-toned neutrals, pen-ink blue, figures set like a statement.
- **Moment:** the balance on Home. One large figure on a quiet card; everything else stays neutral.
- **Signature:** the capture dot, a small filled dot beside the "J" mark that stands for a payment caught. It is also the Capture status dot.

## Palette & Color Roles
One brand color; everything else is a tinted neutral or a muted meaning color.
- **Ink blue** (`primary` `#243FB0` text, `primaryFill` `#2A47C7` fills, `#9DB1FF` on dark): the only brand color. Primary buttons, selection, links, the logo. `accent*` reuses the same values on purpose.
- **Paper neutrals** (`background` `#F6F6F3`, `surface` `#FFFFFF`, `border` `#E2E2DB`; dark `#0E0F12` / `#16181C` / `#2A2E35`): all surfaces and hairlines.
- **Slate** (`secondary*`): neutral outline buttons and unselected chips. Not a second brand color.
- **Green** (`positive*`): money owed to you, settled, success.
- **Red** (`negative*`): money you owe, errors, destructive actions.
- **Amber** (`warning*`): needs attention (pending captures, "needs details").
- Fills are dark enough to carry white text (`onPrimary` is white in light mode, near-black ink on the light fills in dark mode).
- Weights: 400, 500, 600 only (`bold` maps to 600). Hierarchy comes from size and color, not weight.
- Radii: controls and cards `12`, sheets `16`, pills full.
- The typeface is still the system font. A custom family (for example a humanist sans with tabular figures) needs the font files bundled and checked on a device first.

## Screen List (Page-by-Page Redesign Order)
1. **Group 1 — Onboarding Guide, Welcome & Auth**: First-launch 4-slide guide (auto-capture, 1-tap split, connected loop, private by design), Welcome (`Create account`, `Sign in`, `Continue without an account`), Create account (name, email, password show/hide & rules, consent checkbox with privacy/terms modal), Sign in, Forgot password, optional post-sign-in automatic capture prompt.
2. **Group 2 — Home**: Balance hero card, Item box swipe/quick actions, Add Expense button, recent shared activity.
3. **Group 3 — Add Expense / Split Flow & Item Box Detail**: Amount-first entry, payer(s), split mode, receipt photo, Item box detail.
4. **Group 4 — Groups**: Group list with avatar stacks and balance chips, friend-picker member creation, group detail.
5. **Group 5 — Friends**: Friend list, add friend or placeholder (ID/QR entry points), friend detail history.
6. **Group 6 — Personal**: Month switcher, budget progress, entries first, add-expense bottom sheet, category bars, insights link.
7. **Group 7 — Settings & Account**: Profile photo, language, theme, capture settings, privacy/data, debug-only Developer section (`Design Playground`, replay guide, sample data toggle).
8. **Group 8 — My ID / QR / Share**: Visual profile sharing card and QR display.

## How to Change the Design
1. Edit **`design/tokens.json`** (colors for `light`/`dark`, typography scale, `8 px` spacing grid, radius, elevation).
2. Run **`npm run design:build`** to regenerate `packages/ui/src/theme/tokens.ts`.
3. Open **Design Playground** in a debug build (`__DEV__ || isDebugBuild`) to inspect every token and reusable component in Light and Dark modes.
4. Run `npm run lint`, `npm run typecheck`, and `npm run test` before committing.
