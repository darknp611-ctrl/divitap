# @divitap/ui

Shared design tokens, theme, and React Native components. Screens should use this package instead of one-off styles.

## Tokens

`packages/ui/src/theme/tokens.ts` is generated from `design/tokens.json`:

```bash
npm run design:build
```

Do not edit `tokens.ts` by hand. Edit the JSON source and regenerate. A unit test fails when the generated file is stale.

## Theme

`ThemeProvider` exposes the active color scheme. The app supports `light`, `dark`, and `system`. Use the theme hook instead of reading `useColorScheme` directly so the user preference wins.

## Components

| Component | Use |
|---|---|
| `Amount` | Formatted money with sign and currency |
| `Avatar` | Person or group avatar |
| `BalanceChip` | Compact balance indicator |
| `Banner` | Inline status or warning |
| `BottomSheet` | Modal sheet |
| `BottomTabs` | Primary navigation |
| `Button` | Primary, secondary, and destructive actions |
| `Card` | Grouped content surface |
| `Chip` | Filters and categories |
| `EmptyState` | Empty lists and first-run states |
| `FloatingActionButton` | Primary create action |
| `GradientSurface` | Branded gradient container |
| `Input` | Text, amount, and search input |
| `ListItem` | Settings and entity rows |
| `Logo` | DiviTap mark |
| `SkeletonLoader` | Loading placeholder |
| `Snackbar` | Transient feedback |
| `Toggle` | Boolean setting |
| `TopBar` | Screen header |
| `DesignPlayground` | Development-only token/component preview |

## Usage

```tsx
import { Button, Card, Amount, useTheme } from '@divitap/ui';

export function BalanceCard() {
  const theme = useTheme();
  return (
    <Card>
      <Amount amountMinor={1450} currency="USD" />
      <Button label="Settle up" onPress={() => {}} />
    </Card>
  );
}
```

## Rules

- No hardcoded hex colors, font sizes, or spacing in components or screens.
- New shared components need light and dark behavior.
- New interactive components need a `testID` or `accessibilityLabel` when used in a screen.
- Keep business logic out of this package.
- Add a unit test for token or formatting behavior.

## Tests

```bash
npm test
```

## Related documents

- [`../../docs/design/README.md`](../../docs/design/README.md)
- [`../../docs/design/design-system.md`](../../docs/design/design-system.md)
- [`../../design/tokens.json`](../../design/tokens.json)
