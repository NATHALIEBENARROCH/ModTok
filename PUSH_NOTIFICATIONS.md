# Phone notifications (1.1)

Written Dec 3, 2026. Part of version 1.1.

## What it does

- The first time someone opens the **Feed**, the iPhone asks "ModTok would like to send you notifications" (Allow / Don't Allow).
- Alerts go to the phone for:
  - a new follower
  - a like on your post (once per person per post per day, so no spam)
  - a comment on your post
  - **You made a sale!** (to the seller, when the order is paid)
  - your order shipped / was delivered (to the buyer)
  - (ready for later: "@name is going live")
- Tapping an alert opens the right page (the profile, the post, the comments, or Orders).
- A **bell** on the Feed (next to ⊕) opens **Activity**, the list of all alerts, with a red number for new ones. The app icon shows the same number.
- No alerts between people who blocked each other. Logging out stops alerts on that phone.
- Alerts go through Expo's push service, which is free.

## Turn it on (after merging and pulling)

1. **Supabase SQL** (same way as Part D): run `supabase/v1_2_push_notifications.sql`, **after** `v1_2_post_comments.sql`. Safe to run again.
2. **Server function** (Terminal):
   `cd ~/Developer/modtok && npx --yes supabase@latest functions deploy send-push --project-ref nfklspshcnthsoholtjc --no-verify-jwt`
3. **New build** (Terminal):
   `cd ~/Developer/modtok && EAS_NO_VCS=1 npx eas-cli build -p ios --profile production`
   It will ask about **Push Notifications** (for example "Generate a new Apple Push Notifications service key?"). Answer **Yes** to each one. If it asks you to sign in to Apple, use your Apple developer account as before.
4. **Submit** (Terminal): `cd ~/Developer/modtok && EAS_NO_VCS=1 npx eas-cli submit -p ios --latest`

## Test it (TestFlight build, real iPhone)

1. Account A on the iPhone: open Feed → tap **Allow**.
2. Account B (another phone, or the web/second account): follow A, like A's post, comment on it. The iPhone gets 3 alerts within a few seconds.
3. Tap an alert: it opens the post, comments or profile.
4. Feed → bell: the alerts are listed and the red number goes away.

Alerts don't work in the iPhone Simulator.

## App Store notes

- What's New: "Get notified when someone follows you, likes or comments on your post, or buys from you."
- App Privacy: no new data types to declare.
