# Mod Mystery: "Guess who wore this?" (daily game)

One outfit a day, shown as separate pieces with four answers. Everyone gets one guess, and the
answer comes the next day. People can play in three places:

- **App:** at the top of the Feed (For you).
- **Web:** modtokapp.com/mystery, with no account. The page offers the app and a free account.
- **Email:** an optional daily email with the pieces and a link to play. Off until step 5 below.

The question is either "Guess who wore this?" (celebrities, famous people in history) or "Guess
when this was worn?" (the evolution of fashion).

- **The day changes at midnight, Toronto/Montreal time**, for everyone.
- **The answer stays secret.** The app only receives it the next day.
- **Rating:** 1 to 5 stars, before or after the answer. The average shows once you have rated.
- **🔥 Streak:** right answers in a row.
- **Share:** Instagram, WhatsApp, Messages, Messenger, Copy link, More. The text never gives
  the answer away. If you rated the outfit, your stars are in the text and on the Instagram picture.

## Turn it on, in this order

1. Publish the web page: merge the Mod Mystery pull request in `modtok-website`. Until step 2 it
   says "The first mystery is coming soon".
2. Supabase > SQL Editor > New query > paste `supabase/v1_14_guess_who_wore_this.sql` > Run.
   The result should show info@modtokapp.com.
3. Same again with `supabase/v1_15_first_mysteries.sql`. It fills the next free days: seven stars
   first, starting today with Timothée Chalamet, then eight mysteries from history. The web version is live from this moment.
4. Make the next app build. No new packages or permissions.

5. Daily email, whenever you are ready:
   1. In Resend > Domains, add and verify modtokapp.com (it gives DNS records to copy).
   2. Save the secrets `MYSTERY_EMAIL_FROM` (for example `Mod Mystery <mystery@modtokapp.com>`),
      `MYSTERY_EMAIL_ADDRESS` (the company's mailing address, required by Canadian law; a P.O. box
      is fine) and `MYSTERY_EMAIL_ENABLED=true`. `RESEND_API_KEY` is already saved.
   3. `npx supabase functions deploy mystery-email --no-verify-jwt`
   4. Run `supabase/v1_16_mystery_daily_email.sql`. It sends at 8 AM Toronto/Montreal time.

   The sign-up box on the web page appears by itself once the secrets and function are in place.
   To stop: run `select cron.unschedule('mystery-daily-email');`
   Resend's free plan sends 100 emails a day, so it needs a paid plan before the list passes that.

Until the SQL is run and an outfit is added, players see no change in the Feed.

## Add outfits

Sign in as info@modtokapp.com > Feed > **Add today's outfit** (or tap the game > **Plan the next
outfits**). Add photos of the pieces, or use a saved outfit, then who wore it, three other names,
and what to show the next day. Plan several days at once; each one appears by itself.
Once an outfit is in the Feed its pieces and names are locked, but the answer's text, link and
photo can still be completed.

To let another account add outfits, run this with their ModTok email:

```sql
insert into public.daily_look_editors (user_id)
select id from auth.users where lower(email) = lower('their@email.com')
on conflict do nothing;
```

Choose **Who wore it?** or **When was it worn?** for the question, and fill in **Photo credit**
when the picture needs one.

## How the emails follow Canadian law (CASL)

People tick an empty box to agree, then confirm from a first email. Nothing else is sent before
that. Every email names the company and its mailing address and has a one-click unsubscribe.

## Pictures from history

Paintings and photos that are out of copyright are free to use, but check each source. The first
ones are listed with their sources in the website's `images/mystery/SOURCES.md`.

## Photos of celebrities

- A press, Google or Instagram photo needs a licence, even when it is public. Licensed photos
  come from agencies such as Getty Images; ask for commercial/app use, because an "editorial"
  licence often does not cover it.
- Without a licensed photo, add the link to the original post. The answer shows the name, the
  pieces and a "See the look" button.
- Stylists, influencers and members who agree to take part can send their own photo.
- Names have rights too. Don't write that a person uses or likes ModTok, and have a lawyer check
  before using celebrity names to promote the app (ads, App Store pictures).

## Not in this version

A phone alert when the answer is out, and choosing the outfit from members' posts.
