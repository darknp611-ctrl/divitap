# Redesign requirements

Sources, in priority order: Word change log (`design/reference/DiviTap Home screen change log.docx`), HTML mockups, screenshots, existing conventions.
Reference files live in `design/reference/` (kept local, not committed: about 60 phone screenshots). Status: `done`, `partial`, `todo`, `n/a`.

| ID | Type | Screen | Requirement | Status |
|---|---|---|---|---|
| DOC-001 | UI | Home | Flat dark theme, solid aqua balance card, solid aqua logo tile, header | done |
| DOC-002 | UI | Home | Swipeable Item box, category-tinted cards, N waiting / i of N | done |
| DOC-003 | feature | Home | Auto-capture permission screen (4 steps) | done (Capture privacy screen) |
| DOC-004 | UI | Home | Split menu: item header, saved groups, Custom Split to Add Expense, category colour | done |
| DOC-005 | animation | Home | Ignore/Personal arc-flight icon (900ms), ring, bounce, 520ms card fade, 780ms track slide | partial: card fade and shrink only |
| DOC-006 | UI | Home | Currency button and 14-currency sheet | done (display only) |
| DOC-007 | feature | Home | Trash bin: Restore, Delete, Clear all | partial: Restore real; Delete/Clear hide rows on device only |
| DOC-008 | feature | Home | + Alert simulated banner, Scan receipt | partial: simulation never saved; Scan routes to capture health |
| DOC-009 | UI | Groups | List, letter avatars on random colours, quick-add "+", New Group / Join sheets | done |
| DOC-010 | UI | Group detail | Aqua balance box, Add Expense, Settle Up, 4 tabs | partial: tabs kept, colours restyled |
| DOC-011 | feature | Group detail | Settle Up zeroes the balance | partial: existing settleUp route, not re-verified |
| DOC-012 | UI | Friends / Friend detail | Add Friend sheet, quick-add, Ledger / Profile tabs | partial |
| DOC-013 | UI | Expense detail | Bottom sheet with Edit / Dispute / Delete / Done | partial: restyled, still a full screen |
| DOC-014 | UI | Add Expense | Auto-detected category icon, category picker, 6 split modes, recurring | done |
| DOC-015 | UI | Bottom bar | Floating pill, 5 tabs | done |
| DOC-016 | UI | Personal | Donut by category, legend, 4 sub-tabs, space switcher, Reports | done (this PR) |
| DOC-017 | feature | Currency | Real currency conversion / live rates | todo: needs a rates source, ask first |
| DOC-018 | feature | Capture | Permanent delete of ignored captures | todo: needs a native/storage change |
| DOC-019 | UI | Personal | Month selector changes the month | todo: pill is display only |
| DOC-020 | UI | Settings | Re-skin | todo: no mockup supplied |

## Conflicts and decisions
- Mockup "Owner" role and "Import CSV (Splitwise Format)": not copied (equal rights; no competitor name).
- Dark-only: Settings theme toggle has no effect.
- Reference folder is `design/reference/` (singular), not `design/references/`.
- Comparison document `deepseek_html_*.html` is a text comparison, not a screen.
