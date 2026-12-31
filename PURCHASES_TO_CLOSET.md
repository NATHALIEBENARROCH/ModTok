# Turn on "Add my purchases": step by step

Each person gets a private ModTok email address. Order emails sent there become closet pieces, with
the shop's photos. The feature stays hidden in the app until step 4 is done, and nothing changes
for people using the app today.

## Step 1. Merge the code
Open the pull request, click **Merge pull request**, then **Confirm merge**.

## Step 2. Set up the database
1. Open supabase.com > the **ModTok** project > **SQL Editor** > **+ New query**.
2. Paste all of **purchases-to-closet.sql** and click **Run**. You should see "Success. No rows returned".

From now on, pieces bought on ModTok also go into the buyer's closet by themselves.

## Step 3. Put the server online
In Terminal, paste this line and press Enter:

    cd ~/Developer/modtok && git checkout main && git pull && npx --yes supabase@latest functions deploy closet-email --no-verify-jwt --project-ref nfklspshcnthsoholtjc

## Step 4. Connect the email address (Resend)
1. Open resend.com and sign in with info@modtokapp.com.
2. Click **Emails**, then the **Receiving** tab. Find the ModTok receiving address, which ends in **.resend.app**. The part after the @ is the *domain* (for example `abc123.resend.app`).
3. Click **Webhooks**, then **Add webhook**. Paste this address:

       https://nfklspshcnthsoholtjc.supabase.co/functions/v1/closet-email

   Choose the event **email.received** only, and save. Open the webhook and copy its **signing secret** (starts with `whsec_`).
4. In Supabase, open **Edge Functions > Secrets** and add two secrets:
   - `CLOSET_EMAIL_DOMAIN` = the domain from point 2
   - `CLOSET_EMAIL_WEBHOOK_SECRET` = the signing secret from point 3
5. The Resend key already saved in Supabase must have **Full access** (Resend > API Keys). A "Sending access" key cannot read received emails. If it is "Sending access", create a new Full access key and save it as `RESEND_API_KEY`.

## Step 5. New build
Version 1.3.4, iPhone and Android, the usual way.

## Step 6. Test
1. In the app: **+** > **Add my purchases by email** (or Profile > Settings > Add my purchases). Tap **Copy address**.
2. In Mail, open a real order email, tap **Forward**, paste the address, send.
3. About a minute later the pieces are in the closet and the phone shows an alert.

## Before it goes public
- **Privacy Policy** on modtokapp.com: add that people can send order emails to ModTok, that Resend receives them and keeps them up to 30 days, and that Claude (Anthropic) reads them to find the pieces.
- **App Store privacy answers** and **Google Play Data safety**: add emails and purchase history, linked to the person, used for app functionality.

## Costs and limits
- Claude: a few cents per order email (estimate, not measured yet). At most 20 emails a day per person and 500 a day for everyone (`CLOSET_EMAIL_DAILY_LIMIT`, `CLOSET_EMAIL_GLOBAL_LIMIT`).
- Resend free plan: 100 emails a day and 3,000 a month, **received and sent together**, shared with the problem reports and the Mod Mystery emails.
- To switch it off: delete the secret `CLOSET_EMAIL_DOMAIN`. The feature disappears from the app.

## Good to know
- Some shops send no product photo, or block it. The piece is still added, with **Add a photo** on it.
- The confirmation, shipping and delivery emails of one order add its pieces once.
- Returned pieces from other shops are not removed by themselves. A refunded ModTok order is.
- Later, addresses can end in a ModTok domain. Old addresses keep working while the .resend.app webhook stays on.
