# Brand accounts

A 4th account type next to **For myself**, **Stylist** and **Influencer**.

## What brands get
- **Sign-up / Settings > Account type:** "I'm a brand". A **Brand** badge shows on their profile and posts.
- **Logo:** Brand studio > Add your logo (or Edit Profile). The whole logo is placed on a white or black background (no forced crop) and saved as the profile picture (`profiles.avatar_url`), so it shows on the profile, posts, comments and item pages.
- **Brand studio** (the My closet | Brand studio switch on the first tab):
  - **Add your collection:** upload up to 30 photos at a time (camera or library), with optional background clean-up. Pieces go into the brand's own closet, so they can also style them, post looks and go live.
  - **List a piece:** choose a piece, name, description, price, and **sizes with stock** (XS–XXL, numbers, shoe sizes, one size, or custom). Listed as *New with tags*.
  - **Stock:** every piece with its sizes, + / − to change stock (0 takes a size off sale).
  - **Share my shop / View my shop**, and counts: pieces for sale, units in stock, sold.
- **Shoppers:** one card per piece in the marketplace ("Sizes S · M · L"), a size picker on the item page, "Only 2 left" when stock is low, and **Try it on** like any other piece.

## How stock works (supabase/v1_13_brands.sql)
- One listing per size (`stock`, shared `size_group`, `source_item_id` = the collection piece).
- When a size goes into checkout, exactly one piece is held and the rest stay for sale as a new listing of the same size. If the checkout is cancelled or expires, the piece goes back into the size that is still for sale. Checkout, bundles, labels and refunds are unchanged.
- Only brand accounts can have more than 1 in stock.

## Money
- Free for the first 3 months after the account becomes a brand (`profiles.brand_since`), then ModTok keeps **10%** of the item price (`orders.brand_fee_cents`, taken in the Stripe application fee). Buyers still pay shipping and Buyer Protection.
- Change with Supabase secrets on the `marketplace-checkout` function: `BRAND_SALE_BPS` (default 1000 = 10%) and `BRAND_FREE_DAYS` (default 92).
- Live-show sales do not take the brand fee yet.

## Turning it on
1. Supabase > SQL Editor: run `supabase/v1_13_brands.sql`.
2. Deploy: `npx --yes supabase@latest functions deploy marketplace-checkout --project-ref nfklspshcnthsoholtjc`
3. Build the app as usual.
