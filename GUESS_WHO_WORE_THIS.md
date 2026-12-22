# Mystery Mod: "Guess who wore this?" (daily game in the Feed)

One outfit a day at the top of the Feed (For you), shown as separate pieces with four names.
Everyone gets one guess. The next day the Feed shows who wore it.

- **The day changes at midnight, Toronto/Montreal time**, for everyone.
- **The answer stays secret.** The app only receives it the next day.
- **Rating:** 1 to 5 stars, before or after the answer. The average shows once you have rated.
- **🔥 Streak:** right answers in a row.
- **Share:** Instagram, WhatsApp, Messages, Messenger, Copy link, More. The text never gives
  the answer away. If you rated the outfit, your stars are in the text and on the Instagram picture.

## Turn it on

1. Supabase > SQL Editor > New query > paste `supabase/v1_14_guess_who_wore_this.sql` > Run.
   The result should show info@modtokapp.com.
2. Make the next app build. No new packages, permissions, secrets or functions.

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
