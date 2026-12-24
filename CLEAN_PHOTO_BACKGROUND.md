# Clean up background (clothing photos)

After you take or choose a photo of a clothing item, tap **Clean up background**.
ModTok cuts the item out, trims it, and centres it on a clean white background.
**Back to my photo** goes back to the original photo.

It uses FASHN's background removal (the same FASHN account and key as virtual try-on),
1 credit per photo. Each person gets 30 clean-ups a day and ModTok as a whole 1,000 a day,
so the bill stays capped. Failed clean-ups don't count.

## Fill it out, as if worn

For a piece photographed flat (on a carpet, a bed...), **Fill it out, as if worn** removes the
background and fills the piece out, as if someone invisible were wearing it. It uses FASHN's
Agent Images and then its background removal: 3 credits per photo, and 2 of the 30 daily clean-ups.

The real photo is always saved too. The piece's page has **Use my original photo**, and a
marketplace listing shows buyers the real photo under the AI one.

No SQL. Deploy `remove-background` (step 2 below) **before** the new app build goes out. The
wording that guides the AI is `WORN_PROMPT` in the function, so the look can be tuned with a
deploy only, no new build.

## Turn it on (one time)

1. In Supabase, open **SQL Editor**, paste all of `supabase/v1_2_clean_photo.sql`, click **Run**.
2. In Terminal on the Mac:

   ```
   cd ~/Developer/modtok && npx --yes supabase@latest functions deploy remove-background --project-ref nfklspshcnthsoholtjc
   ```

3. Build the app again (the button lives in the app, so it needs a new build):

   ```
   cd ~/Developer/modtok && EAS_NO_VCS=1 npx eas-cli build -p ios --profile production
   ```

Optional limits (Supabase secrets): `PHOTO_CLEANUP_DAILY_LIMIT` (default 30),
`PHOTO_CLEANUP_GLOBAL_LIMIT` (default 1000).
