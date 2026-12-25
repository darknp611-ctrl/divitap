# Google Play subscriptions

How Premium is sold: the app opens Google's payment sheet, hands the purchase to the Supabase function `play-billing`, the function asks Google whether it is real and paid, and only then sets the plan in `entitlements`. Google pays the owner.

These names are in the code and must match exactly: app `com.divitap.app`, subscription ID `premium`, base plans of one month and one year.

## Owner steps
Do A and B first: Google's checks can take days. Nobody else should enter the bank, tax or identity details.

### A. Accounts
1. Play Console (`play.google.com/console`): create a developer account, pay the one-time fee, finish the identity check.
2. Play Console → **Setup → Payments profile**: add bank account and tax details.
3. Create the app: name DiviTap, type App, **Free** (Premium is sold inside; a free app can sell subscriptions).

### B. First upload
Google shows the subscription page only after an upload that contains its billing library.
1. Follow [release.md](release.md) for the signing key and the GitHub secrets, then run the **Release bundle** workflow on `main`.
2. Upload the `.aab` under **Testing → Internal testing** and add your own Gmail address as a tester.

### C. The subscription
1. **Monetize with Play → Products → Subscriptions → Create subscription**. Product ID `premium`, name DiviTap Premium.
2. Add base plan `monthly`: auto-renewing, 1 month, 2.99. Activate it.
3. Add base plan `yearly`: auto-renewing, 1 year, 30.49. Activate it.
4. Choose the currency you mean for these prices; Google converts for other countries.

### D. Let the server ask Google
1. Google Cloud console: pick or make a project, enable **Google Play Android Developer API** and **Cloud Pub/Sub API**.
2. **IAM → Service accounts → Create**: name `divitap-billing`, no project roles. Open it → **Keys → Add key → JSON**. The file is a secret: never put it in the repository or a chat.
3. Play Console → **Users and permissions → Invite new user**: the service account's email, for this app only, with **View financial data** and **Manage orders and subscriptions**.
4. Supabase dashboard → **Edge Functions → Secrets**: add `GOOGLE_SERVICE_ACCOUNT`, value = the whole content of the JSON file. Then delete the file from the computer.

### E. Let Google tell the server about renewals and refunds
1. Google Cloud → **Pub/Sub → Topics → Create**: `divitap-play`. In its permissions add `google-play-developer-notifications@system.gserviceaccount.com` as **Pub/Sub Publisher**.
2. Add a subscription to the topic: type **Push**, address `https://<project-ref>.supabase.co/functions/v1/play-billing`.
3. Play Console → **Monetize with Play → Monetization setup → Real-time developer notifications**: enable, enter `projects/<cloud-project>/topics/divitap-play`, **Send test notification**, save.

### F. Try it without paying
1. Play Console → **Settings → License testing**: add your Gmail address.
2. Install DiviTap from the internal testing link (not the test build from this repository, which never reaches Google), sign in, and buy a plan with the "Test card, always approves". Test plans renew every few minutes and end by themselves.
3. Check: Premium appears; **Restore purchases** works after a reinstall; another DiviTap account on the same phone does not get Premium; cancelling keeps Premium until the paid time ends.

## Deploying the server part
1. Apply migration 23 (`npx supabase db push`).
2. `npx supabase functions deploy play-billing --no-verify-jwt`. Google's messages carry no Supabase login; the function checks the app's login itself.

## If something goes wrong
- "Your purchase could not be checked": read the function's log. It names the failed step, never the purchase or the person. `Google login failed` means the secret is wrong; `Google Play failed: 401` or `403` means step D3 is missing or not active yet.
- A purchase that is never confirmed is refunded by Google after three days, so nobody pays for nothing.
- Refunds: Play Console → **Order management**. The plan ends when Google's message arrives.
