# Manual Test Checklist (Real Samsung Phone — No USB Cable Needed)

Follow these steps on your physical Samsung phone after Phase 1 CI completes:

## 1. Download & Install the CI-Built Debug APK
1. On your phone's browser (or transfer via Quick Share/Drive), open your private GitHub repo `darknp611-ctrl/divitap` → **Actions** tab → latest passing **CI** run → **Artifacts** → download **`divitap-debug-apk`**.
2. Extract the zip on your phone (My Files → tap the zip → Extract) and tap **`app-debug.apk`** to install it.
3. If Android asks *"Allow from this source"* for My Files / Chrome, toggle it **On** and tap **Install**.
4. **If Samsung still blocks installation ("App not installed" / "Blocked for security"):**
   - Open **Settings → Security and privacy → Auto Blocker** and turn **Auto Blocker** **Off** temporarily while testing the debug APK (re-enable after testing if you prefer).
   - If Google Play Protect prompts *"Unsafe app blocked"*, tap **More details → Install anyway** (debug APKs use a local test signing key, not a Play Store release key).
   - If you previously installed an older `DiviTap` build with a different signing key, uninstall **DiviTap** first, then install `app-debug.apk`.

## 2. Allow Restricted Settings & Grant Notification Access
1. Open **Settings → Apps → DiviTap**.
2. Tap the **three-dot menu (`⋮`)** in the top-right corner and tap **Allow restricted settings** (enter your phone PIN/biometrics if asked).
   *(If you don't see the three-dot menu yet, try Step 3 first — Android shows the "Restricted setting" dialog, and after tapping OK the `⋮` option appears in App Info.)*
3. In **DiviTap**, tap **Enable Notification Access** (or **Settings → Capture Privacy & Permissions**), toggle consent **On**, and tap **Open Android Notification Access Settings**.
4. Find **DiviTap Payment Capture** and turn it **On**.
5. Return to **DiviTap** and confirm **Notification Access: ENABLED** appears at the top (and grant Notifications permission if asked).

## 3. Battery Optimization Check (Samsung One UI)
1. Open **Settings → Apps → DiviTap → Battery**.
2. Select **Unrestricted** (so Samsung's background cleaner does not kill `DiviTapNotificationListenerService` when the screen is locked).

## 4. Real Wallet Payment Test (Phone Locked & App Closed)
1. Swipe **DiviTap** away from the Recents app switcher so the app is completely closed, then **lock your phone screen**.
2. Make a real purchase using **Samsung Wallet** or **Google Wallet** (or an allowlisted bank app) and wait for the wallet payment notification to appear.
3. Unlock your phone and open **DiviTap → Refresh Pending Inbox**.
4. **Check & record:**
   - [ ] Did DiviTap capture the payment while locked and closed?
   - [ ] Did the amount, currency, and merchant match?
   - [ ] Does tapping **Share** open **Add Expense** pre-filled without creating a shared debt until you tap **Save Expense**?
   - [ ] Does tapping **Personal** add the entry only to **Personal Spaces** with zero shared balance impact?

## 5. Phase 1 Sharing, Splits & Personal Spaces Verification
1. Open the **Groups** tab, create a group with a friend/placeholder member, and add an expense (test **Equal**, **Exact**, or **Percent** split).
2. Open the saved expense in **Expense Detail**, post a comment, and confirm the **Append-Only Audit History** records a new version without overwriting the original.
3. Tap **Settle Up** from the group's **Simplified Debts** card and record a partial or full settlement.
4. Open the **Personal** tab and verify **Combined Personal Total** equals your personal expenses plus your share of shared expenses for the month.

## 6. Offline & Privacy Test
1. Turn on **Airplane mode** on your phone.
2. Open **DiviTap**, verify captured Pending Inbox items, Groups, Friends, and Personal Spaces all load from encrypted on-device SQLite (`SQLCipher`), and add an offline expense or personal entry.
3. Open **Settings → Export Local Data (JSON)** and verify the JSON export preview loads locally without internet.
4. Turn **Airplane mode** off when finished.

## 7. Password Reset & Email Confirmation (hosted project only)
Local Supabase has confirmations off, so these round trips can only be checked against the hosted project.
1. On the phone, **Settings > Sign In > Forgot password**, enter your email, send. The message says to open the link on this phone.
2. Open the email **on the same phone** and tap the link. DiviTap opens on **Set a new password**. Save a new one, then sign out and sign in with it.
3. Tap the same link again: DiviTap shows "This link has expired or was opened on another phone" with a button to request a new one.
4. Create a new account. DiviTap shows **Check your email** with the address. Tap **Resend email**, then open the newest link on this phone: you are signed in.
5. While signed in as one account, open another account's link: DiviTap asks "Sign out of <email> and continue?". Cancel keeps you signed in.
