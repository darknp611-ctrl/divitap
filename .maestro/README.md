# Maestro E2E Flows

Android end-to-end flows for the `divitap_test` emulator. Maestro drives the installed debug APK through real screens.

## Run everything

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/e2e.ps1
```

The script starts the emulator if needed, installs the newest debug APK, reverses the Supabase port, runs the flows, and writes JUnit results to `test-results/`.

Run a single flow:

```powershell
maestro test .maestro/theme_smoke.yaml
```

Use a physical device (this wipes the app's data on that device):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/e2e.ps1 -Device <adb-serial>
```

## Flow index

| Flow | Area |
|---|---|
| `phase1_navigation_smoke.yaml` | Navigation shell |
| `phase1_personal_and_privacy.yaml` | Personal spaces and privacy |
| `phase1_splits_and_ledger.yaml` | Splits and ledger |
| `itemized_split.yaml` | Itemized split: own amounts, equal remainder, over-total message |
| `phase2_budgets_recurring.yaml` | Budgets and recurring expenses |
| `phase2_import_i18n.yaml` | CSV import and localization |
| `phase3_ios_capture_health.yaml` | iOS capture health screen |
| `phase4_insights_modes_digest.yaml` | Insights, modes, digest |
| `auth_link_expired.yaml` | Expired auth link |
| `sync1_identity_link.yaml` | Identity migration |
| `sync2_invitations.yaml` | Invitations and sync |
| `friends_remove.yaml` | Remove a friend |
| `group1_onboarding_auth.yaml` | Group onboarding and auth |
| `group2_home_redesign.yaml` | Home redesign |
| `capture_smoke.yaml` | Capture smoke test |
| `capture_prepare.yaml` | Capture preparation helper |
| `import_and_help.yaml` | Import screen, Need Help placeholder and Google button without an account |
| `smoke_settings.yaml` | Settings smoke test |
| `theme_smoke.yaml` | Theme switching |
| `subflows/` | Reusable subflows |

## Conventions

- Every interactive element needs a stable `testID` or `accessibilityLabel`.
- A flow must be independent enough to run alone.
- Prefer `testID` over visible text; translations break text selectors.
- Put shared steps in `subflows/`.
- Do not put real payment data in a flow. Use the synthetic notification injection described in [`../AGENTS.md`](../AGENTS.md).
- Debug builds may allow the test notification package; release builds must not.

## Related documents

- [`../docs/engineering/testing.md`](../docs/engineering/testing.md)
- [`../docs/engineering/manual-test-checklist.md`](../docs/engineering/manual-test-checklist.md)
- [`../scripts/README.md`](../scripts/README.md)
