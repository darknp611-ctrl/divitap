# Juvaru design system: Hybrid ("Ledger" chrome, one "Pulse" moment)

Status: draft for owner review, 2026-12-12. Concept chosen by owner: **Hybrid**.
Provisional until confirmed: Electric aqua = **#7DF9FF** (owner's earlier pick; the prompt suggested #1DE9B6).
Every contrast ratio below was measured with the WCAG 2.x formula, not estimated.

## 0. Pilot v2 override (owner's reference image, 2026-12-12)
The owner supplied a Home reference (`reference-home.jpg`). Where it differs, it wins:
- **Surfaces turn teal-dark:** page #141C1B, hero card gradient #143D37 -> #10201F with a hairline border, inner tiles #0F1B19, Item box dashed.
  Light mode mirrors it: page #F2F6F5, card #D6F1EB -> #F6FBFA, white tiles (all text pairs >= 5.2:1).
- **Aqua becomes the brand and action colour:** logo tile, "Set up" button, + button, active tab. Ink blue is retired,
  so the logo and app icon change. Dark text on aqua: #0B4F45 (5.9:1).
- **Signal colours from the reference:** aqua #5FEAD5, owed #49DE82 (10.1:1 on tiles), owe #FF6E82 (6.6:1). Light mode keeps
  deep #167D3E / #BD1C3F for text. The earlier brand picks (#7DF9FF, #2DFA7C, Amaranth) remain an option, shown with the mockup's switch.
- **Header:** "Welcome back" + the account name (app name when offline), capture pill right.
- **Tab bar:** floating pill, icons only, active tab in a tinted pill. Labels move to accessibility labels.
- **Item box stays prominent** on Home (reference keeps it); Recent moves below it.
- **Weights:** the reference uses bold (700) for figures and titles; allowed for those two uses only.

## 0b. Many colours (owner decision, 2026-12-12: "both")
1. **Theme colour, chosen by the person** in Settings > Appearance: Mint (default, owner's reference), Electric aqua,
   Indigo night, Lime, Amber, Violet. A theme sets the accent (logo, buttons, +, active tab), owed/owe shades and the
   surface tint, in dark and light. Stored on the phone like the language. Every pair is computed to >= 4.5:1
   (measured range 4.8 to 18.3).
2. **Colour tags used together inside every theme:** six tag colours (mint #5FEAD5, blue #6EA8FF, amber #FFB547,
   violet #B79CFF, coral #FF8A65, lime #B6E84A), each as a tinted tile with readable ink (>= 4.5:1).
   - Groups: a colour picked at creation (changeable), stored with the group.
   - People: colour derived from the name, so Sam is always the same colour on every phone.
   - Categories: fixed per category (food coral, transport blue, groceries lime, coffee amber...).
   - + menu: Receipt photo amber, Add expense in the theme accent.
   Owed green and owe pink never change meaning and are not tag colours.



For money, trust comes from reading a number and knowing at once what it means.
Three words:
- **Calm.** The interface is quiet so the number is the loudest thing. Neutral surfaces, few borders, one action colour.
- **Exact.** Tabular figures, amounts aligned in one right-hand column, a sign and a side label on every balance ("owes you", "you owe"). No rounding, no vague totals.
- **Warm.** Paper-tinted neutrals, plain friendly words ("Delete expense", not "Delete Expense (Append-Only)"), names and initials instead of ids.

The one loud moment: the **balance card on Home**, filled with the colour of where you stand, and the **aqua + button**.
Everywhere else stays calm.

## 2. Colour

### 2.1 Brand colours and their roles

| Role | Brand | Light theme | Dark theme | Rule |
|---|---|---|---|---|
| Owed to you | Spring green #2DFA7C | text **#167D3E** (4.80 on paper), pill **#D8F7E1** with #167D3E (4.54) | text **#2DFA7C** (12.76 on surface), pill **#143925** (9.18) | Never #2DFA7C as text on light (1.29). |
| You owe, errors | Amaranth #DD214A | text **#BD1C3F** (5.70 on paper), pill **#F4E1E2** with #BD1C3F (4.91) | text **#E45070** (4.81 on surface), pill **#33121C** (4.57) | #DD214A itself fails as small text on paper (4.42) and on dark (3.72-4.01). |
| Captured automatically | Electric aqua #7DF9FF | dot and fill only; text **#3B7578** (4.85) | text **#7DF9FF** (14.27) | Never aqua as text on light (1.15). |
| Main actions | Ink blue (current) | fill #2A47C7, white text (8.70) | fill #9DB1FF, ink text | Unchanged: buttons, links, selected tab label. Logo and app icon unchanged. |

### 2.2 The Pulse moment (Home only)

| Hero balance card | Fill | Text | Contrast |
|---|---|---|---|
| You are owed | #2DFA7C | ink #0E0F12 | 13.76 |
| You owe | #DD214A | white | 4.78 (figure is 32+ sp, large-text rule 3.0) |
| Settled | ink #15171A (light) / surfaceMuted (dark) | white / text | 17.96 |
| + button | #7DF9FF | ink #0E0F12 icon | 15.39 |

### 2.3 Neutrals (unchanged tokens)
Light: background #F6F6F3, surface #FFFFFF, surfaceMuted #EDEDE8, text #15171A, textMuted #595E66 (6.6), border #E2E2DB.
Dark: background #0E0F12, surface #16181C, surfaceMuted #1E2126, text #EDEEF0, textMuted #9AA0AA (6.9), border #2A2E35.

### 2.4 Token changes
Replace `positive*`, `negative*` values with 2.1. Add `capture`, `captureSoft`, `captureText`, `heroOwed`, `heroOwe`, `heroSettled`, `onHero*`.
`warning` stays. Nothing else changes. All screens keep reading colours from tokens only.

## 3. Type
One family: the system font (Roboto on Android, SF on iOS). No font download, best for 8 languages (Devanagari, Arabic).
Weights: 400 body, 500 labels and amounts, 600 titles. No 700+.
Figures: `fontVariant: ['tabular-nums']` on every amount.

| Token | Size | Use |
|---|---|---|
| display | 40 | Hero balance figure only |
| title | 22 | Screen titles |
| subtitle | 17 | Section headings (was card titles at 22: too many headings) |
| body | 16 | Rows, inputs, amounts in lists |
| caption | 13 | Meta, timestamps, side labels |

Sentence case everywhere ("Add expense", "Simplified debts"). Header titles never truncate: shorter titles ("Capture setup", "Capture health").

## 4. Spacing, shape, depth
Spacing: existing 4-point grid 4/8/16/24/32/48. Screen edge 16, inside a section 16, between sections 24. Rows 56 tall (64 with two lines).
Radius: controls 12, sections and cards 16, pills full. Remove the one-off radii (7, 18, 20, 24).
Depth: no shadows on cards (dark mode cannot show them). Sections are surface on background, no border.
Only the + button and bottom sheets get elevation (md).

## 5. Motion
One easing curve (ease-out cubic). Durations: 120 ms press feedback, 200 ms small changes (toggle, chip), 280 ms sheets and screen pushes.
Press: scale 0.97 + light haptic on the + button and Save. Balance numbers change instantly (no counting animation). Respect "reduce motion".

## 6. Icons
Lucide (already installed; SVG drawn on the device, no network). One stroke 1.75, sizes 20 in rows and buttons, 24 in the tab bar and + button.
Icons take the text colour of their row; no coloured icons except the aqua capture dot.
Where icons appear: tab bar, + button, row leading icons on Home activity (category), back arrow, empty states. Not on every button.

## 7. Components
| Layer | Components | Change |
|---|---|---|
| Tokens | tokens.json -> tokens.ts | 2.4 colour changes, type scale 3 |
| Primitives | Button, Chip, Input, Toggle, Avatar, Card | Button: disabled looks clearly disabled (40% opacity, no fill change). Card -> plain section. |
| Money | Amount, BalanceChip, **new MoneyRow** | One row everywhere: avatar/name left, side label + signed amount right, coloured by side. |
| App pieces | BottomNav, ScreenHeader, **new HeroBalance**, **new AddButton** (+ with sheet of 3 most-used groups), **new CurrencyPicker** (one button that opens a list, replaces 14 chips) | |

## 8. Boundaries
The redesign changes only how things look and are arranged. It does not change: money and split logic (packages/core),
sync, the database, capture parsing, permissions, privacy copy meaning, or any testID. If a screen needs a logic change to
look right (for example resolving member names, defect D1), it is listed separately and done as its own fix.

## 9. Decisions still open
1. Aqua hex #7DF9FF (provisional) or #1DE9B6.
2. Pilot (Home + Add expense) first, or all screens.
