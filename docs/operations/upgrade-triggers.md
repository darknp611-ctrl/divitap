# Upgrade triggers: what to buy and when

Everything runs free today. Plan limits change often: **check current pricing** on each vendor's pricing page before deciding; the numbers below are "what to watch", not quotes.

| Service | Free-tier limit that bites | Watch where | Trigger to buy | What you buy |
|---|---|---|---|---|
| Supabase | Project pauses after inactivity; database size cap; monthly active users, egress, storage caps; no point-in-time recovery | Dashboard > Reports / Usage | Real users depend on it (the pause or a missing backup would hurt), or any usage meter above ~70% of its cap | Pro plan: no pause, daily backups, bigger caps. First choice if you pay for anything. |
| Expo EAS | Limited free builds per month (queue priority is low); OTA updates limited by monthly active users | expo.dev > Billing | Cannot get builds when needed, or update users near the cap | Paid EAS plan |
| Google Play | One-time developer registration fee (already needed to publish) | Play Console | Before first public release | One-time fee |
| Apple Developer | Annual membership | n/a | Before any iOS TestFlight/App Store (Phase 3) | Annual fee |
| Uptime monitor | Free plan check interval and number of monitors | Provider dashboard | Need faster than free interval or more monitors | Paid monitor plan (low priority) |
| Email (invites / auth) | Supabase built-in auth email is rate-limited | Supabase > Auth > Rate limits | Invite or sign-up emails delayed or dropped | Custom SMTP provider (many have a free tier) |
| GitHub | Actions minutes on private repos | Settings > Billing | CI queue stops | Paid minutes, or make CI lighter |

## Order of spending
1. Supabase Pro, the moment real people's balances live there.
2. Custom SMTP, when invite emails start to matter.
3. EAS plan, only if builds or updates get blocked.
4. Everything else: when its meter says so.

Decision log: record each purchase and the meter that triggered it in `docs/product/decisions.md`. W5 spent nothing and bought nothing.
