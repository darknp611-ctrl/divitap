# /gate (end of phase)
1. Run the full suite: lint, typecheck, unit, DB/RLS, sync, Android instrumentation, and Maestro E2E. Ask where to run on emulator or on Physical phone everytime.
2. Update docs/engineering/manual-test-checklist.md with steps I must do on my real Samsung phone WITHOUT a cable and with a cable: install the CI-built APK, Allow restricted settings (app info, three-dot menu), grant notification access, make a real wallet payment with phone locked and app closed, battery-optimization check, offline test.
3. Make CI produce a downloadable debug APK artifact.
4. Write docs/reports/gate-report.md: pass/fail per layer, Maestro flows passed/failed, parser accuracy on the fixture corpus, what could NOT be verified, honest risks.
5. Tag the commit (phase-0-done, phase-1-done...). Stop and wait for my approval.
