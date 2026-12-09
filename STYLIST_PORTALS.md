# Stylist and influencer portals (version 1.2)

1.1 was released Dec 8, 2026; this ships in 1.2.0.

## What it is
- At sign-up, people choose **For myself**, **I'm a stylist** or **I'm an influencer** (they can change it later in Settings > Account type).
- Stylists and influencers get a badge and a **My closet | Studio** switch on the first tab.
- **Stylist studio:** invite clients (link or code), open a client's closet, **Add clothes** in bulk (camera or up to 30 photos, optional background clean-up), **Send an outfit**, and set **Prices and payouts** (closet setup fee + monthly plan that includes a live session).
- **Clients:** accept the invite, then in Settings > My stylist: pay the setup fee, start or cancel the monthly plan, turn off closet edits, or remove the stylist.
- **Influencer studio:** "Share my page" link, quick actions, and a "Shop my looks" row on their profile.
- **Money:** clients pay through Stripe; the stylist is paid to their payout account (the same one used for selling). ModTok keeps **10%** (`STYLING_PLATFORM_BPS`, default 1000).

## Turning it on (once, when 1.2 ships)
1. Supabase > SQL Editor: run `supabase/v1_3_pro_portals.sql`, then `supabase/v1_3_styling_payments.sql`.
2. Deploy the functions:
   `cd ~/Developer/modtok && npx --yes supabase@latest functions deploy styling-payments marketplace-webhook --project-ref nfklspshcnthsoholtjc`
3. Stripe > Developers > Webhooks > the ModTok endpoint > add these events:
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
4. Build the app as usual and submit.

## Note for App Review
Paid styling is a person-to-person service: the stylist sets up the client's physical wardrobe, and every monthly plan includes a live one-on-one session (video call or home visit). Payments go through Stripe under guideline 3.1.3(d) / 3.1.3(e). No digital content is sold.
