# Decisions log (this run)

## DEC-1: Scope of this pass
- Door: two-way
- Options: (A) attempt the full 8-phase master prompt in one pass (screenshot audit, live Supabase, live Sentry, full de-bulk redesign, feature completeness pass, APK); (B) do a real, honest device audit + fix the concrete bugs/bulk issues found + verified debug APK, and list the rest as a scoped backlog for explicit next steps.
- Chosen: B. The full prompt is many days of work; attempting all of it in one shot without the user able to review each step risks low-quality, unverified changes (exactly what "zero fake evidence" forbids). Each phase 2+ item (Supabase live wiring, Sentry live wiring, merge to main, hosted migrations) still needs the user's explicit go-ahead per the session's standing limits.
- Confidence: 90
- Reversal: continue the remaining phases in a follow-up pass once the user reviews this one.
- Evidence: docs/audit/UI-AUDIT.md, docs/audit/PLAN.md
