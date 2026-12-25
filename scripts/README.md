# Scripts

Repository automation. Run these from the repository root unless noted.

| Script | Platform | Purpose |
|---|---|---|
| `build-tokens.mjs` | Cross-platform | Generate `packages/ui/src/theme/tokens.ts` from `design/tokens.json` |
| `e2e.ps1` | Windows | Build/install the debug APK and run the Maestro flows on an emulator |
| `start-emulator.ps1` | Windows | Start the `divitap_test` Android emulator and wait for boot |
| `test-db.ps1` | Windows | Apply migrations and run SQL tests against local Supabase |
| `test-db.sh` | macOS/Linux/CI | Same database tests using `psql` and `DATABASE_URL` |
| `verify-setup.ps1` | Windows | Check Java, Android SDK, adb, emulator, and Gradle |
| `e2e-ci.sh` | Linux | Run the Maestro flows on the GitHub emulator (`offline` or `sync`) |
| `verify-e2e-setup.ps1` | Windows | Check the Maestro/E2E prerequisites |

## Common commands

```bash
npm run design:build
npm run test:db
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/e2e.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-emulator.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify-setup.ps1
```

## Conventions

- Scripts resolve the repository root from `$PSScriptRoot` or `import.meta.url`; do not assume the current directory.
- Fail fast with a clear message. Do not silently skip a missing tool.
- Never print secrets or environment values that may contain keys.
- PowerShell scripts should work on Windows PowerShell 5.1 and PowerShell 7 where practical.
- New scripts need a row in this table and a mention in the relevant doc.

## Related documents

- [`../docs/onboarding/local-setup.md`](../docs/onboarding/local-setup.md)
- [`../.maestro/README.md`](../.maestro/README.md)
- [`../docs/operations/ci-cd.md`](../docs/operations/ci-cd.md)
